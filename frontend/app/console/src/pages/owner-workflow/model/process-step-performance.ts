import { deviationPercent, gradedRuns, violationTone, type DeviationTone } from './process-step-standard';
import type { WorkflowProcess, WorkflowStage, WorkflowStep } from './process-workspace-model';

/** Earlier runs a step needs before it is compared; fewer stay out of the list instead of showing noise. */
export const MIN_BASELINE_SAMPLES = 5;
const DAY_MS = 86_400_000;

interface Bucket {
  count: number;
  totalSeconds: number;
  /** Band cells of each row of the day. */
  bandCounts: number[][];
}

export const stepsOf = (stage: WorkflowStage): WorkflowStep[] => [
  ...stage.branch.steps,
  ...(stage.branch.ways ?? []).flatMap((way) => way.steps),
  ...(stage.branch.afterSteps ?? []),
];

/** Per step and day buckets from the DiFlow daily rows,. */
function bucketsOf(
  process: WorkflowProcess,
  metric: 'PROCESSING' | 'WAITING' = 'PROCESSING',
): Map<string, Map<string, Bucket>> {
  const byStep = new Map<string, Map<string, Bucket>>();
  const add = (stepId: string, date: string, count: number, totalSeconds: number, bandCounts: number[]) => {
    const days = byStep.get(stepId) ?? new Map<string, Bucket>();
    const bucket = days.get(date) ?? { count: 0, totalSeconds: 0, bandCounts: [] };
    bucket.count += count;
    bucket.totalSeconds += totalSeconds;
    bucket.bandCounts.push(bandCounts);
    days.set(date, bucket);
    byStep.set(stepId, days);
  };
  for (const row of process.dailyRows ?? [])
    if (row.metric === metric && row.count > 0) add(row.stepId, row.date, row.count, row.totalSeconds, row.bandCounts);
  return byStep;
}

const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);

export interface PeriodStep {
  stepId: string;
  label: string;
  /** Runs measured in the window. */
  cases: number;
  /** Mean processing seconds over the window. */
  meanSeconds: number;
  /** Percent change of the mean against the window just before; absent without enough runs there. */
  changePercent?: number;
  /** Mean seconds waiting for a taker over the window; null when the source measured none. */
  waitSeconds: number | null;
  /** Standard processing seconds the server picked for the viewed span; null when none exists yet. */
  standardSeconds: number | null;
  /** Percent above the standard; absent without a standard. */
  deviation?: number;
  /** Verdict of the span's graded runs; absent without a standard or with too few runs. */
  tone?: DeviationTone;
  /** Graded runs of the span in the red cells, shown apart because a green step can still hide a few. */
  redRuns: number;
  /** Graded runs of the span per tone. */
  runs: Record<DeviationTone, number>;
  /** Percent thresholds above the standard that raise the warning level; empty without a standard. */
  warningBands: number[];
  /** Mean seconds and runs per day of the window, oldest first; null where nothing ran. */
  dailySeconds: (number | null)[];
  dailyWaitSeconds: (number | null)[];
  dailyCases: number[];
}

export interface PeriodSteps {
  /** Last day with any measurement; absent when nothing was measured. */
  endDate?: string;
  steps: PeriodStep[];
}

/**
 * Every measured step over the last `windowDays` days, in process order, each compared with the days before.
 * The window ends on `lastDate` (the hotel's today) when given, so a day without runs reads as empty; without it the
 * window ends on the last day that has any measurement.
 */
export function periodSteps(process: WorkflowProcess, windowDays: number, lastDate?: string): PeriodSteps {
  const byStep = bucketsOf(process);
  const waits = bucketsOf(process, 'WAITING');
  const endDate =
    lastDate ??
    [...byStep.values()]
      .flatMap((days) => [...days.keys()])
      .sort()
      .at(-1);
  if (!endDate) return { steps: [] };
  const end = Date.parse(endDate);
  const dayAt = (back: number) => dayKey(end - back * DAY_MS);
  const window = Array.from({ length: windowDays }, (_, index) => dayAt(windowDays - 1 - index));
  const before = Array.from({ length: windowDays }, (_, index) => dayAt(2 * windowDays - 1 - index));
  const known = new Map(
    process.stages.flatMap((stage) => [stage, ...stepsOf(stage)].map((step) => [step.id, step.label] as const)),
  );
  const total = (days: Map<string, Bucket>, keys: string[]) =>
    keys.reduce(
      (sum, key) => ({
        count: sum.count + (days.get(key)?.count ?? 0),
        totalSeconds: sum.totalSeconds + (days.get(key)?.totalSeconds ?? 0),
        bandCounts: [...sum.bandCounts, ...(days.get(key)?.bandCounts ?? [])],
      }),
      { count: 0, totalSeconds: 0, bandCounts: [] as number[][] },
    );
  const steps = [...byStep.entries()].flatMap(([stepId, days]) => {
    const label = known.get(stepId);
    const now = total(days, window);
    if (!label || !now.count) return [];
    const previous = total(days, before);
    const meanSeconds = now.totalSeconds / now.count;
    const waiting = total(waits.get(stepId) ?? new Map<string, Bucket>(), window);
    const dailyMean = (buckets: Map<string, Bucket> | undefined) =>
      window.map((key) => {
        const bucket = buckets?.get(key);
        return bucket?.count ? bucket.totalSeconds / bucket.count : null;
      });
    const standard = process.standards?.find((item) => item.stepId === stepId && item.metric === 'PROCESSING');
    const bands = standard?.warningBands ?? [];
    const deviation = deviationPercent(meanSeconds, standard?.referenceSeconds);
    const graded = gradedRuns(now.bandCounts);
    const previousMean = previous.count >= MIN_BASELINE_SAMPLES ? previous.totalSeconds / previous.count : null;
    return [
      {
        stepId,
        label,
        cases: now.count,
        meanSeconds,
        changePercent:
          previousMean && previousMean > 0
            ? Math.round(((meanSeconds - previousMean) / previousMean) * 100)
            : undefined,
        waitSeconds: waiting.count ? waiting.totalSeconds / waiting.count : null,
        standardSeconds: standard?.referenceSeconds ?? null,
        deviation,
        warningBands: bands,
        tone: deviation == null ? undefined : violationTone(graded),
        redRuns: graded.bad,
        runs: graded,
        dailyCases: window.map((key) => days.get(key)?.count ?? 0),
        dailySeconds: dailyMean(days),
        dailyWaitSeconds: dailyMean(waits.get(stepId)),
      } satisfies PeriodStep,
    ];
  });
  const order = [...known.keys()];
  return { endDate, steps: steps.sort((a, b) => order.indexOf(a.stepId) - order.indexOf(b.stepId)) };
}

/** Steps the process defines, so the report can say how many have no measurement yet. */
export const countSteps = (process: WorkflowProcess) =>
  new Set(process.stages.flatMap((stage) => stepsOf(stage).map((step) => step.id))).size;

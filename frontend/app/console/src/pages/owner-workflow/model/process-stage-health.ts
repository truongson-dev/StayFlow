import type { TransitionStatus } from '@repo/entities/process-map';
import type { Translate } from '@/shared/i18n';
import { stepsOf, type PeriodStep } from './process-step-performance';
import { deviationLevel, deviationPercent, deviationTone, type DeviationTone } from './process-step-standard';
import type { WorkflowProcess } from './process-workspace-model';

const SEVERITY: Record<DeviationTone, number> = { good: 0, watch: 1, warn: 2, bad: 3 };

/** The one colour scale: good is green, watch yellow, warn orange, bad red; no tone means no verdict, drawn grey. */
export type HealthTone = DeviationTone;

const STATUS_TONE: Partial<Record<TransitionStatus, HealthTone>> = {
  GREEN: 'good',
  YELLOW: 'watch',
  ORANGE: 'warn',
  RED: 'bad',
};

/** Tone of a live case's clock; absent while it has no verdict. */
export const statusTone = (status: TransitionStatus | null | undefined): HealthTone | undefined =>
  status ? STATUS_TONE[status] : undefined;

/** The worst of several tones, so a stage or case reads as bad as its worst part. */
export function worstTone(tones: (HealthTone | undefined)[]): HealthTone | undefined {
  return tones.reduce<HealthTone | undefined>(
    (worst, tone) => (tone && (!worst || SEVERITY[tone] > SEVERITY[worst]) ? tone : worst),
    undefined,
  );
}

/** How far a mean sits from its standard as a share of it: 1 is exactly on standard. Absent without a standard. */
export const standardRatio = (step: PeriodStep) =>
  step.standardSeconds ? step.meanSeconds / step.standardSeconds : undefined;

/** The map and the process line draw the same scale with these tone names; no tone is drawn grey. */
export const mapTone = (tone?: HealthTone): 'success' | 'warning' | 'alert' | 'danger' | null =>
  tone === 'good'
    ? 'success'
    : tone === 'watch'
      ? 'warning'
      : tone === 'warn'
        ? 'alert'
        : tone === 'bad'
          ? 'danger'
          : null;

/** The short word a tone is said with, so a colour never stands alone. */
export const toneWord = (tone: HealthTone, t: Translate) =>
  ({ good: t('Đúng hạn'), watch: t('Sắp trễ'), warn: t('Chậm'), bad: t('Rất chậm') })[tone];

/** Tone of a length of time against a step's standard; absent when the step has no standard. */
export function toneAgainstStandard(
  seconds: number,
  standard: { referenceSeconds: number | null; warningBands: number[] } | undefined,
): HealthTone | undefined {
  const deviation = deviationPercent(seconds, standard?.referenceSeconds);
  if (deviation == null || !standard) return undefined;
  return deviationTone(deviationLevel(deviation, standard.warningBands), standard.warningBands.length);
}

export interface RankedStep {
  stepId: string;
  label: string;
  stageLabel: string;
  /** Absent when the step has no measurement in the span. */
  measured?: PeriodStep;
  /** What the step reads as: the verdict of its finished runs in the span. */
  tone?: HealthTone;
  /** Cases running at the step now that are already late; shown apart, they never change the verdict. */
  lateRunning: number;
}

/**
 * Every step the process defines: the slowest first, and among equally slow ones those with cases running now,
 * then the furthest above their standard; unmeasured steps last.
 * `running` holds the tones of the cases now running at each step.
 */
export function rankedSteps(
  process: WorkflowProcess,
  steps: PeriodStep[],
  running: ReadonlyMap<string, HealthTone[]> = new Map(),
): RankedStep[] {
  const byId = new Map(steps.map((step) => [step.stepId, step]));
  const severity = (row: RankedStep) => (row.tone ? SEVERITY[row.tone] : -1);
  return process.stages
    .flatMap((stage) =>
      stepsOf(stage).map((step): RankedStep => {
        const measured = byId.get(step.id);
        return {
          stepId: step.id,
          label: step.label,
          stageLabel: stage.label,
          measured,
          tone: measured?.tone,
          lateRunning: (running.get(step.id) ?? []).filter((tone) => tone === 'warn' || tone === 'bad').length,
        };
      }),
    )
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        severity(b.row) - severity(a.row) ||
        Number(running.has(b.row.stepId)) - Number(running.has(a.row.stepId)) ||
        (b.row.measured?.deviation ?? -Number.MAX_SAFE_INTEGER) -
          (a.row.measured?.deviation ?? -Number.MAX_SAFE_INTEGER) ||
        a.index - b.index,
    )
    .map(({ row }) => row);
}

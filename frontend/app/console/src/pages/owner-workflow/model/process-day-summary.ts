import { worstTone, type HealthTone, type RankedStep } from './process-stage-health';
import type { PeriodStep } from './process-step-performance';
import type { WorkflowVisit } from './process-workspace-model';

const TONES: HealthTone[] = ['good', 'watch', 'warn', 'bad'];

/** The tones of the cases running now at each step. */
export function liveTonesByStep(
  visits: WorkflowVisit[],
  toneOf: (visit: WorkflowVisit) => HealthTone | undefined,
): Map<string, HealthTone[]> {
  const byStep = new Map<string, HealthTone[]>();
  for (const visit of visits) {
    const tone = toneOf(visit);
    if (visit.stepId && tone) byStep.set(visit.stepId, [...(byStep.get(visit.stepId) ?? []), tone]);
  }
  return byStep;
}

/**
 * Cases a stage finished in the span: every case passes each step of a branch it takes, so the busiest step of the
 * stage bounds how many went through it. Null when none of its steps was measured: unknown, not zero.
 */
export function stageFinished(stepIds: string[], rows: Map<string, RankedStep>): number | null {
  const counts = stepIds.flatMap((id) => rows.get(id)?.measured?.cases ?? []);
  return counts.length ? Math.max(...counts) : null;
}

export type StageTiming =
  /** No step of the stage was measured in the span. */
  | { kind: 'none' }
  /** Steps were measured but none has a standard to be judged by. */
  | { kind: 'noStandard' }
  /** The measured step furthest above its standard, with the measurement itself. */
  | { kind: 'slowest'; row: RankedStep; measured: PeriodStep };

/** What a stage's steps say about time: the step that runs furthest above its standard in the span. */
export function stageTiming(stepIds: string[], rows: Map<string, RankedStep>): StageTiming {
  const measured = stepIds.flatMap((id) => {
    const row = rows.get(id);
    return row?.measured ? [{ row, measured: row.measured }] : [];
  });
  if (!measured.length) return { kind: 'none' };
  const judged = measured.filter((item) => item.measured.deviation != null);
  if (!judged.length) return { kind: 'noStandard' };
  const slowest = judged.reduce((top, item) => (item.measured.deviation! > top.measured.deviation! ? item : top));
  return { kind: 'slowest', ...slowest };
}

/** A count short enough for a narrow stage: 1200 reads 1.2K. */
export function compactCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

export interface StepToneCounts {
  good: number;
  watch: number;
  warn: number;
  bad: number;
  /** Steps measured but with no standard to judge them by. */
  noStandard: number;
  /** Steps with no measurement at all in the span. */
  noData: number;
  total: number;
}

/** How many steps read in each tone; every step lands in exactly one of the six. */
export function stepToneCounts(rows: RankedStep[]): StepToneCounts {
  const counts: StepToneCounts = { good: 0, watch: 0, warn: 0, bad: 0, noStandard: 0, noData: 0, total: rows.length };
  for (const row of rows) {
    if (row.tone) counts[row.tone] += 1;
    else if (row.measured) counts.noStandard += 1;
    else counts.noData += 1;
  }
  return counts;
}

/** Steps over their standard: slow and very slow, never about-to-be-late. The one number the title pill and the step list share. */
export const slowStepCount = (counts: StepToneCounts) => counts.warn + counts.bad;

export interface CaseToneCounts {
  good: number;
  /** About to be late: counted apart, never as late. */
  watch: number;
  /** Late: slow. */
  warn: number;
  /** Late: very slow. */
  bad: number;
  /** Running cases with no verdict yet (no standard, no clock or paused). */
  unrated: number;
  cases: number;
}

/** Cases that count as late: slow and very slow, never about-to-be-late. */
export const lateCaseCount = (counts: CaseToneCounts) => counts.warn + counts.bad;

/** How many running cases read in each tone; a case with steps in several places reads as its worst one. */
export function caseToneCounts(
  visits: WorkflowVisit[],
  toneOf: (visit: WorkflowVisit) => HealthTone | undefined,
): CaseToneCounts {
  const byCase = new Map<string, (HealthTone | undefined)[]>();
  for (const visit of visits) byCase.set(visit.caseId, [...(byCase.get(visit.caseId) ?? []), toneOf(visit)]);
  const counts: CaseToneCounts = { good: 0, watch: 0, warn: 0, bad: 0, unrated: 0, cases: byCase.size };
  for (const tones of byCase.values()) {
    const worst = worstTone(tones);
    if (worst) counts[worst] += 1;
    else counts.unrated += 1;
  }
  return counts;
}

/** The worst tone of a set of counts, so a headline can say how bad the day reads. */
export const worstCounted = (counts: StepToneCounts): HealthTone | undefined =>
  [...TONES].reverse().find((tone) => counts[tone] > 0);

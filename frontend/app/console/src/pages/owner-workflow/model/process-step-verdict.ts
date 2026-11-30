import { gradedRunTotal, violatedPercent, type DeviationTone } from './process-step-standard';
import type { RankedStep } from './process-stage-health';

/** The violation levels, lightest first. */
export const VIOLATION_TONES: DeviationTone[] = ['watch', 'warn', 'bad'];

const NO_RUNS: Record<DeviationTone, number> = { good: 0, watch: 0, warn: 0, bad: 0 };

export interface StepVerdict {
  kind: 'none' | 'noStandard' | 'few' | 'good' | 'violated';
  runs: Record<DeviationTone, number>;
  graded: number;
  /** Whole percent of graded runs that broke the standard. */
  percent: number;
  tone?: DeviationTone;
}

/** Why a step reads as it does in the viewed span, in the same terms its colour was decided by. */
export function stepVerdict(row: RankedStep | undefined): StepVerdict {
  const measured = row?.measured;
  const runs = measured?.runs ?? NO_RUNS;
  const graded = gradedRunTotal(runs);
  const base = { runs, graded, percent: violatedPercent(runs), tone: measured?.tone };
  if (!measured) return { ...base, kind: 'none' };
  if (measured.standardSeconds == null) return { ...base, kind: 'noStandard' };
  if (!base.tone) return { ...base, kind: 'few' };
  return { ...base, kind: base.tone === 'good' ? 'good' : 'violated' };
}

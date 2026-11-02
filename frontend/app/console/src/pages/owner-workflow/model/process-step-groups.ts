import { standardRatio, type RankedStep } from './process-stage-health';
import type { PeriodStep } from './process-step-performance';

export type StepTab = 'attention' | 'all';

/** A step that is slow, very slow or about to be late; the ones the owner should look at. */
export const needsAttention = (row: RankedStep) => row.tone === 'warn' || row.tone === 'bad' || row.tone === 'watch';

/** The tab the list opens on: the steps to look at, or everything when none needs a look. */
export const defaultStepTab = (rows: RankedStep[]): StepTab => (rows.some(needsAttention) ? 'attention' : 'all');

/** Seconds the mean of a step sits above its standard; absent without a measurement or a standard, negative when faster. */
export const overStandardSeconds = (row: RankedStep): number | undefined =>
  row.measured?.standardSeconds == null ? undefined : row.measured.meanSeconds - row.measured.standardSeconds;

/** The scale ends at twice the standard, so a step on standard sits mid-way and one far over it does not run off. */
const SCALE = 2;

/** Percent of a track a step's mean fills, the standard sitting at half; absent without a standard. */
export function stepScaleShare(step: PeriodStep): number | undefined {
  const ratio = standardRatio(step);
  return ratio == null ? undefined : Math.min(Math.max(ratio / SCALE, 0.06), 1) * 100;
}

/** How a step is drawn: the ones to look at in full, the ones on standard compact, the rest without a verdict. */
export const stepItemKind = (row: RankedStep): 'detail' | 'compact' | 'plain' =>
  needsAttention(row) ? 'detail' : row.tone === 'good' ? 'compact' : 'plain';

export interface StepGroups {
  /** Slow and very slow steps, the furthest over their standard first. */
  priority: RankedStep[];
  /** About to be late. */
  watch: RankedStep[];
}

/** Splits the steps that need attention by what they read as; each group keeps the order of `rows`, except the priority one. */
export function stepGroups(rows: RankedStep[]): StepGroups {
  const over = (row: RankedStep) => overStandardSeconds(row) ?? Number.NEGATIVE_INFINITY;
  return {
    priority: rows.filter((row) => row.tone === 'warn' || row.tone === 'bad').sort((a, b) => over(b) - over(a)),
    watch: rows.filter((row) => row.tone === 'watch'),
  };
}

const normalize = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim().replace(/\s+/g, ' ');

/** The steps whose name contains the query, ignoring case and diacritics; an empty query keeps them all. */
export function searchSteps(rows: RankedStep[], query: string): RankedStep[] {
  const needle = normalize(query);
  return needle ? rows.filter((row) => normalize(row.label).includes(needle)) : rows;
}

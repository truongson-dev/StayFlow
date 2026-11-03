/**
 * Whole percent a mean sits above its standard; absent without a standard. Faster than standard is negative.
 * Rounded down so 19.6% stays under the 20% band, as the stored band counts grade it.
 */
export function deviationPercent(meanSeconds: number, referenceSeconds: number | null | undefined): number | undefined {
  if (!referenceSeconds || referenceSeconds <= 0) return undefined;
  return Math.floor(((meanSeconds - referenceSeconds) * 100) / referenceSeconds);
}

/** 0 is within standard; each band the deviation reaches adds one level. */
export function deviationLevel(deviation: number, warningBands: number[]): number {
  return warningBands.filter((band) => deviation >= band).length;
}

export type DeviationTone = 'good' | 'watch' | 'warn' | 'bad';

/** Graded runs a step needs in the span before it gets a colour. */
export const MIN_GRADED_RUNS = 5;
/** Percent of graded runs that must break the standard before a step leaves green. */
export const VIOLATION_PERCENT = 30;

/** Tone of a level out of `bands` levels: the first band is a watch, the last is always bad. */
export function deviationTone(level: number, bands: number): DeviationTone {
  if (level <= 0) return 'good';
  if (level >= bands || level >= 3) return 'bad';
  return level === 1 ? 'watch' : 'warn';
}

/** Runs of a span per tone, added up from each day's band cells. */
export function gradedRuns(days: number[][]): Record<DeviationTone, number> {
  const runs = { good: 0, watch: 0, warn: 0, bad: 0 };
  for (const cells of days)
    cells.forEach((count, level) => {
      runs[deviationTone(level, cells.length - 1)] += count;
    });
  return runs;
}

/** Runs of a span that were graded at all. */
export const gradedRunTotal = ({ good, watch, warn, bad }: Record<DeviationTone, number>) => good + watch + warn + bad;

/** Whole percent of graded runs that broke the standard, rounded down to agree with the 30% verdict; 0 without any. */
export function violatedPercent(runs: Record<DeviationTone, number>) {
  const graded = gradedRunTotal(runs);
  return graded ? Math.floor(((graded - runs.good) * 100) / graded) : 0;
}

/** Green below the violation share, else the commonest violation with ties to the heavier; absent on too few runs. */
export function violationTone({ good, watch, warn, bad }: Record<DeviationTone, number>): DeviationTone | undefined {
  const violated = watch + warn + bad;
  const graded = good + violated;
  if (graded < MIN_GRADED_RUNS) return undefined;
  if (violated * 100 < graded * VIOLATION_PERCENT) return 'good';
  if (bad >= warn && bad >= watch) return 'bad';
  return warn >= watch ? 'warn' : 'watch';
}

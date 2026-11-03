import { deviationLevel, deviationPercent } from './process-step-standard';

export interface PeriodFigure {
  value: number;
  /** Against the window of the same length just before; absent when that window is not in the series. */
  change?: number;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : 0);

/** Totals or means over the last `days` values with the change against the `days` before them. */
export function periodFigure(
  values: number[],
  days: number,
  how: 'sum' | 'mean',
  change: 'percent' | 'difference',
): PeriodFigure {
  const total = how === 'sum' ? sum : mean;
  const now = total(values.slice(-days));
  if (values.length < 2 * days) return { value: now };
  const before = total(values.slice(-2 * days, -days));
  if (change === 'difference') return { value: now, change: Math.round(now - before) };
  return { value: now, change: before > 0 ? Math.round(((now - before) / before) * 100) : undefined };
}

/** Mean of `totals` per `counts` over the last `days`, weighted by cases; absent when no case was counted. */
export function weightedMeanFigure(totals: number[], counts: number[], days: number): PeriodFigure | undefined {
  const perCase = (from: number, to?: number) => {
    const cases = sum(counts.slice(from, to));
    return cases > 0 ? sum(totals.slice(from, to)) / cases : undefined;
  };
  const now = perCase(-days);
  if (now === undefined) return undefined;
  const before = totals.length >= 2 * days ? perCase(-2 * days, -days) : undefined;
  return { value: now, change: before ? Math.round(((now - before) / before) * 100) : undefined };
}

/** Axis labels of a window ending on `endDate`: weekday initials for a week, day and month for longer. */
export function windowLabels(endDate: string, days: number): string[] {
  const end = Date.parse(`${endDate}T00:00:00Z`);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(end - (days - 1 - index) * 86_400_000);
    if (days <= 7) return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][date.getUTCDay()]!;
    return `${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

export interface TrendSummary {
  /** Days that have a measurement. */
  knownDays: number;
  /** Per day: whether the day's mean reached a warning level; false where nothing ran. */
  flagged: boolean[];
  slowDays: number;
  /** Index of the slowest flagged day; absent when no day is flagged. */
  worstIndex?: number;
}

/** Days a step ran slower than its standard, judged by the same warning bands as the step's own tone. */
export function trendSummary(
  daily: (number | null)[],
  standardSeconds: number | null,
  bands: number[],
): TrendSummary | undefined {
  if (!standardSeconds) return undefined;
  const flagged = daily.map(
    (seconds) => seconds != null && deviationLevel(deviationPercent(seconds, standardSeconds) ?? 0, bands) > 0,
  );
  let worstIndex: number | undefined;
  flagged.forEach((slow, index) => {
    if (slow && (worstIndex == null || (daily[index] ?? 0) > (daily[worstIndex] ?? 0))) worstIndex = index;
  });
  return {
    knownDays: daily.filter((seconds) => seconds != null).length,
    flagged,
    slowDays: flagged.filter(Boolean).length,
    worstIndex,
  };
}

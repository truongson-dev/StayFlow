/**
 * The span an Operations read covers: the last `days` hotel days, or, with `from` and `to` (hotel dates, inclusive),
 * exactly those days. `days` is always the number of days the span covers.
 */
export interface ProcessPeriod {
  days: number;
  from?: string;
  to?: string;
}

/** The longest span the server reads when it is chosen by dates. */
export const PROCESS_PERIOD_MAX_DAYS = 90;

export function isCustomPeriod(period: ProcessPeriod): period is ProcessPeriod & { from: string; to: string } {
  return period.from !== undefined && period.to !== undefined;
}

/** Query parameters of a span: its dates when chosen by dates, otherwise its day count. */
export function processPeriodQuery(period: ProcessPeriod) {
  return isCustomPeriod(period) ? { from: period.from, to: period.to } : { days: period.days };
}

/** Stable text for query keys and effect dependencies. */
export function processPeriodKey(period: ProcessPeriod) {
  return isCustomPeriod(period) ? `${period.from}..${period.to}` : String(period.days);
}

import { addDays, monthStart, zonedInstant } from '@repo/shared/lib';

/**
 * The span the analytics page reads: a date and a wall-clock time at each end, in the hotel's time zone, the last
 * minute included. The backend decides what is allowed (a year at most, not backwards, not in the future); this
 * model only builds the ranges the page offers and turns one into the instants the backend reads.
 */
export interface AnalyticsRange {
  /** `YYYY-MM-DD`. */
  startDate: string;
  /** `HH:mm`. */
  startTime: string;
  endDate: string;
  endTime: string;
}

export const dayStartTime = '00:00';
export const dayEndTime = '23:59';

/** The ninety days ending today that the page opens on. */
export const defaultAnalyticsDays = 90;

export const analyticsPresets = ['TODAY', 'LAST_7', 'LAST_30', 'THIS_MONTH', 'LAST_MONTH'] as const;
export type AnalyticsPreset = (typeof analyticsPresets)[number];

const wholeDays = (startDate: string, endDate: string): AnalyticsRange => ({
  startDate,
  startTime: dayStartTime,
  endDate,
  endTime: dayEndTime,
});

/** The whole days of the hotel from `days - 1` days before [today] to [today]. */
export const lastDays = (today: string, days: number) => wholeDays(addDays(today, 1 - days), today);

export const defaultAnalyticsRange = (today: string) => lastDays(today, defaultAnalyticsDays);

/** A quick choice as a range of whole days; "this month" runs to today, "last month" is the whole previous month. */
export function presetRange(preset: AnalyticsPreset, today: string): AnalyticsRange {
  switch (preset) {
    case 'TODAY':
      return lastDays(today, 1);
    case 'LAST_7':
      return lastDays(today, 7);
    case 'LAST_30':
      return lastDays(today, 30);
    case 'THIS_MONTH':
      return wholeDays(monthStart(today), today);
    case 'LAST_MONTH': {
      const lastDay = addDays(monthStart(today), -1);
      return wholeDays(monthStart(lastDay), lastDay);
    }
  }
}

/** Whether [range] is exactly [preset] as of [today]. */
export const isPreset = (range: AnalyticsRange, preset: AnalyticsPreset, today: string) =>
  sameRange(range, presetRange(preset, today));

export const sameRange = (a: AnalyticsRange, b: AnalyticsRange) =>
  a.startDate === b.startDate && a.startTime === b.startTime && a.endDate === b.endDate && a.endTime === b.endTime;

/** The same dates read as whole days: the demand tab works per date, so its figures never depend on the times. */
export const asWholeDays = ({ startDate, endDate }: AnalyticsRange) => wholeDays(startDate, endDate);

/** Whether the times do nothing to the figures: the range starts at midnight and ends on the day's last minute. */
export const isWholeDays = (range: AnalyticsRange) => range.startTime === dayStartTime && range.endTime === dayEndTime;

/** The query the backend reads: the first and the last included minute as UTC instants. */
export function analyticsQuery(range: AnalyticsRange, timeZone: string) {
  const instant = (date: string, time: string) =>
    new Date(Date.parse(zonedInstant(date, time, timeZone))).toISOString();
  return { from: instant(range.startDate, range.startTime), to: instant(range.endDate, range.endTime) };
}

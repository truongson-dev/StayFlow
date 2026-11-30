import { isWholeDays, type AnalyticsPeriod, type AnalyticsRange } from '@repo/entities/report';
import { formatBusinessDate, zonedDate, zonedTime } from '@repo/shared/lib';

/** The range as the trigger shows it: both ends with their dates in full, and their times unless the figures ignore them. */
export function rangeTriggerText(range: AnalyticsRange, intl: string, withTimes: boolean): string {
  const end = (date: string, time: string) =>
    withTimes ? `${formatBusinessDate(date, intl)} ${time}` : formatBusinessDate(date, intl);
  return `${end(range.startDate, range.startTime)} → ${end(range.endDate, range.endTime)}`;
}

/**
 * A span in the short words a sentence needs: "22/10 – 31/10", one date for a single day, the times too when the span
 * does not run from midnight to the day's last minute. The year appears only when the span does not start in the year
 * [endDate] (where the range it is read against ends) falls in.
 */
export function spanText(span: AnalyticsRange, endDate: string, intl: string): string {
  const withYear = span.startDate.slice(0, 4) !== endDate.slice(0, 4);
  const date = (value: string) => formatBusinessDate(value, intl, withYear);
  if (!isWholeDays(span)) return `${date(span.startDate)} ${span.startTime} – ${date(span.endDate)} ${span.endTime}`;
  return span.startDate === span.endDate ? date(span.startDate) : `${date(span.startDate)} – ${date(span.endDate)}`;
}

/**
 * The span the backend compared the figures with, read from the response's own `previousFrom` and `previousTo` in the
 * hotel's time zone. The Console never works this span out itself.
 */
export function previousSpanText(period: AnalyticsPeriod, timeZone: string, intl: string): string {
  const read = (instant: string) => {
    const at = Date.parse(instant);
    return { date: zonedDate(at, timeZone), time: zonedTime(at, timeZone) };
  };
  const start = read(period.previousFrom);
  const end = read(period.previousTo);
  const span = { startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time };
  return spanText(span, read(period.to).date, intl);
}

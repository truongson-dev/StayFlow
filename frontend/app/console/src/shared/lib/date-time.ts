import { formatZonedDate, formatZonedTimeDate, zonedTime } from '@repo/shared/lib';

/** Pages without a hotel (Agency, Admin) read times on the device clock. */
const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * R5-10: the console's date-time text of an instant in the hotel time zone, `HH:mm dd/MM/yyyy` (24-hour, time first)
 * in Vietnamese; '—' without an instant. `withYear: false` gives the compact `HH:mm dd/MM` of a dense column (R7-04).
 * Business dates use `formatBusinessDate` from `@repo/shared/lib`.
 */
export function formatDateTime(
  instant: string | null | undefined,
  locale: string,
  timeZone = deviceTimeZone(),
  withYear = true,
): string {
  return instant ? formatZonedTimeDate(instant, locale, timeZone, withYear) : '—';
}

/** R5-10: the calendar day of an instant in the hotel time zone, `dd/MM/yyyy` in Vietnamese; '—' without one. */
export function formatDate(instant: string | null | undefined, locale: string, timeZone = deviceTimeZone()): string {
  return instant ? formatZonedDate(instant, locale, timeZone) : '—';
}

/**
 * The `HH:mm` a list footer says it was loaded at ("Cập nhật lúc"): [loadedAt] is the query's `dataUpdatedAt`, 0 while
 * nothing has loaded, which says nothing.
 */
export function formatLoadedAt(loadedAt: number, timeZone = deviceTimeZone()): string | undefined {
  return loadedAt ? zonedTime(loadedAt, timeZone) : undefined;
}

/**
 * The compact, day-first text of an instant inside a sentence, `dd/MM, HH:mm` on the hotel clock ("26/10, 12:00"), the
 * way the checkout fee step names the planned and the real departure; '—' without an instant.
 */
export function formatDayTime(instant: string | null | undefined, locale: string, timeZone = deviceTimeZone()): string {
  return instant ? `${formatZonedDate(instant, locale, timeZone, false)}, ${zonedTime(instant, timeZone)}` : '—';
}

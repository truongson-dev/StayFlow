import { addDays, formatZonedDate, formatZonedTimeDate, zonedDate } from '@repo/shared/lib';

/**
 * The inbox groups by the hotel's calendar day, like every desk screen reads the hotel clock: today's rows say how
 * long ago they arrived and older rows read the desk's one `HH:mm dd/MM/yyyy` (R5-10) under their day heading.
 */
export function notificationDate(createdAt: string, now: Date, locale: string, timeZone: string) {
  const day = zonedDate(createdAt, timeZone);
  const today = zonedDate(now, timeZone);
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(createdAt)) / 60_000));
  return {
    key: day,
    group:
      day === today ? 'Hôm nay' : day === addDays(today, -1) ? 'Hôm qua' : formatZonedDate(createdAt, locale, timeZone),
    time:
      day === today
        ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
            minutes < 60 ? -minutes : -Math.floor(minutes / 60),
            minutes < 60 ? 'minute' : 'hour',
          )
        : formatZonedTimeDate(createdAt, locale, timeZone),
  };
}

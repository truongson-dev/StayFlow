import { zonedDate, zonedInstant, zonedTime } from '@repo/shared/lib';

/**
 * Convert form fields read on the accommodation clock, whatever the device zone, rejecting dates that do not exist
 * (Date would silently roll them over).
 */
export function zonedExpiry(dateText: string, timeText: string, timeZone: string): string | null {
  const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateText.trim());
  const time = /^(\d{2}):(\d{2})$/.exec(timeText.trim());
  if (!date || !time) return null;
  const day = Number(date[1]),
    month = Number(date[2]) - 1,
    year = Number(date[3]);
  const hours = Number(time[1]),
    minutes = Number(time[2]);
  const calendar = new Date(Date.UTC(year, month, day));
  if (
    year < 1000 ||
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month ||
    calendar.getUTCDate() !== day ||
    hours > 23 ||
    minutes > 59
  )
    return null;
  return new Date(
    Date.parse(zonedInstant(`${date[3]}-${date[2]}-${date[1]}`, `${time[1]}:${time[2]}`, timeZone)),
  ).toISOString();
}

/** The form fields of [instant] on the accommodation clock. */
export function expiryFields(instant: string, timeZone: string) {
  const [year, month, day] = zonedDate(instant, timeZone).split('-');
  return { date: `${day}/${month}/${year}`, time: zonedTime(instant, timeZone) };
}

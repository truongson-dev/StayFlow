/**
 * Business dates (`YYYY-MM-DD`) live in the accommodation time zone, not the device zone. `Intl` gives the zone
 * offset at an instant, so instants and business dates convert without a time zone library.
 */
const pattern = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(instant: number, timeZone: string) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  return values as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>;
}

/** Minutes the zone is ahead of UTC at [instant]. */
function offsetMinutes(instant: number, timeZone: string) {
  const p = parts(instant, timeZone);
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((local - Math.floor(instant / 1000) * 1000) / 60000);
}

/** The business date of [instant] in [timeZone]. */
export function zonedDate(instant: string | number | Date, timeZone: string): string {
  const time =
    instant instanceof Date ? instant.getTime() : typeof instant === 'number' ? instant : Date.parse(instant);
  const p = parts(time, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** The wall-clock `HH:mm` of [instant] in [timeZone]. */
export function zonedTime(instant: string | number | Date, timeZone: string): string {
  const time =
    instant instanceof Date ? instant.getTime() : typeof instant === 'number' ? instant : Date.parse(instant);
  const p = parts(time, timeZone);
  return `${p.hour}:${p.minute}`;
}

/**
 * B93: the calendar day of [instant] in [timeZone] as the reader's two-digit numeric date, `dd/MM/yyyy` in Vietnamese
 * like the date pickers; without [withYear] it is the compact `dd/MM` of lists that span a stay.
 */
export function formatZonedDate(
  instant: string | number | Date,
  locale: string,
  timeZone: string,
  withYear = true,
): string {
  const parts = new Intl.DateTimeFormat(locale, { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' })
    .formatToParts(new Date(instant))
    .map((part) => ({ type: part.type, value: part.value }));
  if (!withYear) {
    // Drops the year with the separator joining it, because Vietnamese alone writes a yearless date as `25-09`.
    const year = parts.findIndex((part) => part.type === 'year');
    parts.splice(year === 0 ? 0 : year - 1, 2);
  }
  return parts.map((part) => part.value).join('');
}

/**
 * B93: the one date-time text of every screen: the date of [formatZonedDate] and the 24-hour wall clock of [instant]
 * in [timeZone], so `dd/MM/yyyy HH:mm` in Vietnamese, without seconds, whatever zone the device is in.
 */
export function formatZonedDateTime(
  instant: string | number | Date,
  locale: string,
  timeZone: string,
  withYear = true,
): string {
  return `${formatZonedDate(instant, locale, timeZone, withYear)} ${zonedTime(instant, timeZone)}`;
}

/*
 * R5-10 date standard (Console first; other apps may adopt it). Stable names, shared by every batch:
 *
 *   formatZonedTimeDate(instant)   "14:05 05/10/2026"  date and time of an instant, 24-hour clock first
 *   formatBusinessDate(date)       "05/10/2026"        a business date `YYYY-MM-DD`, no time zone shift
 *   formatBusinessDayHeader(date)  "T2 05/10"          a day column header (tape chart, daily tables);
 *                                  with `withYear` "T2 05/10/2026", the Console header
 *   formatBusinessMonth(date)      "Tháng 9/2026"      the month of a business date, capitalised
 *
 * Vietnamese is the reference; English (en-GB) writes the same digits, Korean keeps its own order.
 */

/**
 * R5-10: the date and time of [instant] in [timeZone], the 24-hour wall clock first: `HH:mm dd/MM/yyyy` in Vietnamese
 * (`HH:mm dd/MM` without [withYear]). Supersedes the date-first {@link formatZonedDateTime} in the Console.
 */
export function formatZonedTimeDate(
  instant: string | number | Date,
  locale: string,
  timeZone: string,
  withYear = true,
): string {
  return `${zonedTime(instant, timeZone)} ${formatZonedDate(instant, locale, timeZone, withYear)}`;
}

/** A business date `YYYY-MM-DD` as UTC noon, so formatting it never shifts it to a neighbouring day. */
const businessDay = (date: string) => {
  if (!pattern.test(date)) throw new RangeError('Invalid business date');
  return `${date}T12:00:00Z`;
};

/** R5-10: a business date `YYYY-MM-DD` as `dd/MM/yyyy` in Vietnamese, `dd/MM` without [withYear]. */
export function formatBusinessDate(date: string, locale: string, withYear = true): string {
  return formatZonedDate(businessDay(date), locale, 'UTC', withYear);
}

/** Vietnamese short weekdays, Sunday first: Vietnamese `Intl` writes "Th 2", the calendar's own "T2" is shorter. */
const VI_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

/**
 * R5-10: a day column header, the short weekday and `dd/MM`: "T2 05/10" in Vietnamese, "Mon 05/10" in English;
 * [withYear] adds the year ("T2 05/10/2026", the Console header's business date).
 */
export function formatBusinessDayHeader(date: string, locale: string, withYear = false): string {
  const instant = businessDay(date);
  const weekday = locale.toLowerCase().startsWith('vi')
    ? VI_WEEKDAYS[new Date(instant).getUTCDay()]
    : new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(instant));
  return `${weekday} ${formatBusinessDate(date, locale, withYear)}`;
}

/**
 * R5-10: the month of a business date, capitalised: "Tháng 9/2026" in Vietnamese (where `Intl` writes
 * "tháng 9 năm 2026"), "September 2026" in English, the locale's own month name elsewhere. The @di/ui calendar
 * header applies the same rule through its own `calendarMonthLabel` (the UI library may not import this package).
 */
export function formatBusinessMonth(date: string, locale: string): string {
  const day = pattern.exec(date);
  if (!day) throw new RangeError('Invalid business date');
  if (locale.toLowerCase().startsWith('vi')) return `Tháng ${Number(day[2])}/${day[1]}`;
  const text = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(businessDay(date)),
  );
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** The ISO instant, with the zone's offset, of [date] at wall-clock [time] (`HH:mm`) in [timeZone]. */
export function zonedInstant(date: string, time: string, timeZone: string): string {
  const day = pattern.exec(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!day || !clock) throw new RangeError('Invalid business date or time');
  const wall = Date.UTC(+day[1]!, +day[2]! - 1, +day[3]!, +clock[1]!, +clock[2]!);
  // The offset at the wall time itself; a second pass settles instants next to a zone transition.
  let offset = offsetMinutes(wall, timeZone);
  offset = offsetMinutes(wall - offset * 60000, timeZone);
  const sign = offset < 0 ? '-' : '+';
  const absolute = Math.abs(offset);
  const hh = String(Math.floor(absolute / 60)).padStart(2, '0');
  const mm = String(absolute % 60).padStart(2, '0');
  return `${date}T${clock[1]}:${clock[2]}:00${sign}${hh}:${mm}`;
}

/** [date] moved by [days] calendar days. */
export function addDays(date: string, days: number): string {
  const day = pattern.exec(date);
  if (!day) throw new RangeError('Invalid business date');
  return new Date(Date.UTC(+day[1]!, +day[2]! - 1, +day[3]! + days)).toISOString().slice(0, 10);
}

/** Whole calendar days from [from] to [to], negative when [to] is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** First instant (ISO, UTC) of the business [date] in [timeZone]: the zone's own midnight. */
export function zonedDayStart(date: string, timeZone: string): string {
  return new Date(Date.parse(zonedInstant(date, '00:00', timeZone))).toISOString();
}

/**
 * Milliseconds from [instant] to the next midnight in [timeZone], when the hotel's "today" turns over; a screen that
 * stays open waits this long before it reads the new date.
 */
export function msUntilNextZonedDay(instant: number, timeZone: string): number {
  return Date.parse(zonedDayStart(addDays(zonedDate(instant, timeZone), 1), timeZone)) - instant;
}

/** First day of the month of a business date. */
export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

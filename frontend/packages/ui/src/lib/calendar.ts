/**
 * Calendar arithmetic on ISO dates (`YYYY-MM-DD`). Dates are civil days without a time zone:
 * they are counted as UTC epoch days so no device offset or daylight-saving change can shift them.
 */
export type IsoDate = string;

/** 0 = Sunday … 6 = Saturday, as `Date.getUTCDay()`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface DateConstraints {
  /** Earliest selectable date, inclusive. */
  min?: IsoDate;
  /** Latest selectable date, inclusive. */
  max?: IsoDate;
  isDateDisabled?: (date: IsoDate) => boolean;
}

const DAY = 86_400_000;
const pattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** Epoch day of a valid ISO date, or `null` for malformed or impossible dates such as `2026-02-30`. */
export function toEpochDay(value: string): number | null {
  const match = pattern.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return time / DAY;
}

export function isIsoDate(value: unknown): value is IsoDate {
  return typeof value === 'string' && toEpochDay(value) !== null;
}

export function fromEpochDay(day: number): IsoDate {
  const date = new Date(day * DAY);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

const epoch = (value: IsoDate) => {
  const day = toEpochDay(value);
  if (day === null) throw new RangeError(`Invalid ISO date: ${value}`);
  return day;
};

export function addDays(value: IsoDate, days: number): IsoDate {
  return fromEpochDay(epoch(value) + days);
}

/** Moves by whole months, keeping the day when it exists and otherwise the month's last day. */
export function addMonths(value: IsoDate, months: number): IsoDate {
  const date = new Date(epoch(value) * DAY);
  const target = date.getUTCFullYear() * 12 + date.getUTCMonth() + months;
  const year = Math.floor(target / 12);
  const month = target - year * 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return fromEpochDay(Date.UTC(year, month, Math.min(date.getUTCDate(), last)) / DAY);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return epoch(to) - epoch(from);
}

export function startOfMonth(value: IsoDate): IsoDate {
  return `${value.slice(0, 7)}-01`;
}

export function weekdayOf(value: IsoDate): Weekday {
  return new Date(epoch(value) * DAY).getUTCDay() as Weekday;
}

export function startOfWeek(value: IsoDate, weekStartsOn: Weekday): IsoDate {
  return addDays(value, -((weekdayOf(value) - weekStartsOn + 7) % 7));
}

/** Six full weeks containing the month of `value`, so the grid height never changes between months. */
export function monthGrid(value: IsoDate, weekStartsOn: Weekday): IsoDate[][] {
  const first = startOfWeek(startOfMonth(value), weekStartsOn);
  return Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (_, day) => addDays(first, week * 7 + day)));
}

export function sameMonth(a: IsoDate, b: IsoDate): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

/**
 * The calendar header month, capitalised: "Tháng 9/2026" in Vietnamese (where `Intl` writes "tháng 9 năm 2026"),
 * "September 2026" in English, the locale's own month name elsewhere. The same rule as `formatBusinessMonth` of
 * `@repo/shared/lib` (R5-10), which @di/ui may not import; keep the two in step.
 */
export function calendarMonthLabel(value: IsoDate, locale: string): string {
  if (locale.toLowerCase().startsWith('vi')) return `Tháng ${Number(value.slice(5, 7))}/${value.slice(0, 4)}`;
  const text = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    (toEpochDay(value) ?? 0) * 86_400_000,
  );
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** Name of month `month` (1-12): "Tháng 12" in Vietnamese, the locale's own name elsewhere ("December", "12월"). */
export function calendarMonthName(month: number, locale: string): string {
  if (locale.toLowerCase().startsWith('vi')) return `Tháng ${month}`;
  const text = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, month - 1, 1));
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** The day grid's header pill: the month, then the year ("Tháng 12 · 1990", "December · 1990", "12월 · 1990년"). */
export function calendarMonthYearLabel(value: IsoDate, locale: string): string {
  const year = locale.toLowerCase().startsWith('vi')
    ? value.slice(0, 4)
    : new Intl.DateTimeFormat(locale, { year: 'numeric', timeZone: 'UTC' }).format(
        (toEpochDay(value) ?? 0) * 86_400_000,
      );
  return `${calendarMonthName(Number(value.slice(5, 7)), locale)} · ${year}`;
}

/** The calendar day of `now` on the device clock. */
export function todayIsoDate(now: Date = new Date()): IsoDate {
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isDateSelectable(value: IsoDate, { min, max, isDateDisabled }: DateConstraints): boolean {
  if (min && value < min) return false;
  if (max && value > max) return false;
  return !isDateDisabled?.(value);
}

/** Where a day sits in a highlighted run of days. */
export type CalendarDayRole = 'single' | 'start' | 'middle' | 'end';

/** Inclusive run of days; `start === end` is a single day. */
export interface CalendarSpan {
  start: IsoDate;
  end: IsoDate;
}

/** Role of `date` in `span`, or `null` outside it. */
export function spanDayRole(date: IsoDate, { start, end }: CalendarSpan): CalendarDayRole | null {
  if (start === end) return date === start ? 'single' : null;
  if (date === start) return 'start';
  if (date === end) return 'end';
  return date > start && date < end ? 'middle' : null;
}

/**
 * What a press on `date` does to a range picked in two presses from `anchor` (the first press): with no anchor, or
 * on a day before it (or on the anchor itself when the range needs two days), it starts over at `date` (`end` is
 * `null`); otherwise it ends the range at `date`.
 */
export function rangePress(
  anchor: IsoDate | null,
  date: IsoDate,
  allowSameDay: boolean,
): { start: IsoDate; end: IsoDate | null } {
  if (!anchor || date < anchor || (date === anchor && !allowSameDay)) return { start: date, end: null };
  return { start: anchor, end: date };
}

/**
 * The span previewed while a pointer rests on `hovered`: what pressing it would select (`outcome`), and nothing
 * when no day is hovered (the pointer left the grid) or the day cannot be pressed.
 */
export function hoverPreview(
  hovered: IsoDate | null,
  constraints: DateConstraints,
  outcome: ((date: IsoDate) => CalendarSpan | null) | undefined,
): CalendarSpan | null {
  if (!hovered || !outcome || !isDateSelectable(hovered, constraints)) return null;
  return outcome(hovered);
}

/**
 * The latest day a range's start may take: `maxStart` (the end may go past it), never past `max`. While the next
 * press picks the start, a picker hands this to its calendar as `max`, so the days, the arrows, the keys, the year
 * wheel and the months all end on the one date.
 */
export function latestStart(max: IsoDate | undefined, maxStart: IsoDate | undefined): IsoDate | undefined {
  if (maxStart === undefined) return max;
  return max !== undefined && max < maxStart ? max : maxStart;
}

export function clampDate(value: IsoDate, { min, max }: DateConstraints): IsoDate {
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}

/**
 * Grid keyboard movement following the WAI-ARIA date picker pattern: arrows move by day/week,
 * Home/End to the week edges, PageUp/PageDown by month and with Shift by year.
 * Returns `null` for keys the grid does not own. The result is clamped to min/max.
 */
export function moveCalendarFocus(
  value: IsoDate,
  key: string,
  { shiftKey = false, weekStartsOn, ...constraints }: DateConstraints & { shiftKey?: boolean; weekStartsOn: Weekday },
): IsoDate | null {
  const next = (() => {
    switch (key) {
      case 'ArrowLeft':
        return addDays(value, -1);
      case 'ArrowRight':
        return addDays(value, 1);
      case 'ArrowUp':
        return addDays(value, -7);
      case 'ArrowDown':
        return addDays(value, 7);
      case 'Home':
        return startOfWeek(value, weekStartsOn);
      case 'End':
        return addDays(startOfWeek(value, weekStartsOn), 6);
      case 'PageUp':
        return addMonths(value, shiftKey ? -12 : -1);
      case 'PageDown':
        return addMonths(value, shiftKey ? 12 : 1);
      default:
        return null;
    }
  })();
  return next === null ? null : clampDate(next, constraints);
}

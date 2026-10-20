/**
 * The year and month steps of the date pickers, without React: which years the wheel offers, how its keys move,
 * which months can be chosen and where the picker goes after each press. The day grid, the year wheel and the month
 * grid are three steps of one calendar; the picker holds the current step (`useCalendarStep`) and calls these to
 * leave it.
 */
import { addDays, addMonths, clampDate, type DateConstraints, type IsoDate } from './calendar';

const YEARS_BACK = 120;
const YEARS_AHEAD = 10;
const pad = (value: number) => String(value).padStart(2, '0');

/** Inclusive run of years the wheel scrolls through. */
export interface YearRange {
  first: number;
  last: number;
}

/**
 * The years of `min` to `max`; a missing bound falls back to 120 years back or 10 ahead of `today`, so a birth
 * date and a booking both have somewhere to go. That default span grows to take in `shown`, the year the calendar
 * is on, so the wheel always opens on it; a bound the caller gave is never passed. The range is never empty.
 */
export function calendarYearRange({ min, max }: DateConstraints, today: IsoDate, shown: IsoDate): YearRange {
  const todayYear = Number(today.slice(0, 4));
  const shownYear = Number(shown.slice(0, 4));
  const first = min ? Number(min.slice(0, 4)) : Math.min(todayYear - YEARS_BACK, shownYear);
  const last = max ? Number(max.slice(0, 4)) : Math.max(todayYear + YEARS_AHEAD, shownYear);
  return { first, last: Math.max(first, last) };
}

/** The years of a range, oldest first, the way the wheel lists them. */
export function calendarYears({ first, last }: YearRange): number[] {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

export function clampYear(year: number, { first, last }: YearRange): number {
  return Math.min(last, Math.max(first, year));
}

/**
 * Wheel keyboard: Up/Down step one year, PageUp/PageDown ten, Home/End go to the first and last year. The result
 * stays inside the range; `null` for keys the wheel does not own.
 */
export function moveYear(year: number, key: string, range: YearRange): number | null {
  const next = (() => {
    switch (key) {
      case 'ArrowUp':
        return year - 1;
      case 'ArrowDown':
        return year + 1;
      case 'PageUp':
        return year - 10;
      case 'PageDown':
        return year + 10;
      case 'Home':
        return range.first;
      case 'End':
        return range.last;
      default:
        return null;
    }
  })();
  return next === null ? null : clampYear(next, range);
}

/** Enter and Space choose the year in the wheel's band, as a tap on its row does. */
export function isYearChoiceKey(key: string): boolean {
  return key === 'Enter' || key === ' ';
}

/**
 * Whether month `month` (1-12) of `year` has a day within min and max. `isDateDisabled` never closes a month; it
 * only disables days inside the day grid.
 */
export function isMonthSelectable(year: number, month: number, { min, max }: DateConstraints): boolean {
  const first = `${String(year).padStart(4, '0')}-${pad(month)}-01`;
  const last = addDays(addMonths(first, 1), -1);
  if (min && last < min) return false;
  if (max && first > max) return false;
  return true;
}

/**
 * The day that takes keyboard focus once `year` and `month` are chosen: the focused day of the month, shortened to
 * the month's end where it does not exist (31st into February) and clamped into min and max.
 */
export function monthFocusTarget(focused: IsoDate, year: number, month: number, constraints: DateConstraints): IsoDate {
  const focusedYear = Number(focused.slice(0, 4));
  const focusedMonth = Number(focused.slice(5, 7));
  return clampDate(addMonths(focused, (year - focusedYear) * 12 + (month - focusedMonth)), constraints);
}

/** Where the picker is: the day grid, the year wheel (`year` is its draft) or the month grid of `year`. */
export type CalendarStep = { name: 'days' } | { name: 'years'; year: number } | { name: 'months'; year: number };

/** The pill was pressed: the wheel opens on the visible year. */
export function openYears(visible: IsoDate, range: YearRange): CalendarStep {
  return { name: 'years', year: clampYear(Number(visible.slice(0, 4)), range) };
}

/** The wheel settled on `year`. */
export function selectYear(step: CalendarStep, year: number, range: YearRange): CalendarStep {
  return step.name === 'years' ? { name: 'years', year: clampYear(year, range) } : step;
}

/** "Năm hiện tại": the wheel goes to today's year, or to the nearest year it offers. */
export function currentYearStep(step: CalendarStep, today: IsoDate, range: YearRange): CalendarStep {
  return selectYear(step, Number(today.slice(0, 4)), range);
}

/** "Xong": the chosen year opens its months. */
export function finishYears(step: CalendarStep): CalendarStep {
  return step.name === 'years' ? { name: 'months', year: step.year } : step;
}

/** A tap on a year row, or Enter/Space on the wheel: `year` is chosen and its months open, without "Xong". */
export function chooseYear(step: CalendarStep, year: number, range: YearRange): CalendarStep {
  return finishYears(selectYear(step, year, range));
}

/** The back chevron: months to the wheel (keeping its year), the wheel to the days. */
export function stepBack(step: CalendarStep): CalendarStep {
  return step.name === 'months' ? { name: 'years', year: step.year } : { name: 'days' };
}

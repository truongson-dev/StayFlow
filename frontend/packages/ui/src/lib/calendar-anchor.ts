/**
 * Where a picker's calendar stands, without React: the month on show and the day that holds the keyboard focus,
 * both derived from the picker's value. The picker keeps this as state (the user browses months away from the
 * value), so it has to be re-derived whenever the value changes from outside.
 */
import { clampDate, isIsoDate, todayIsoDate, type DateConstraints, type IsoDate } from './calendar';

export interface CalendarAnchor {
  /** The value this anchor was derived from (a civil date, else `null`). */
  value: IsoDate | null;
  /** The day that is the tab stop, kept inside `min`/`max`. */
  focused: IsoDate;
  /** Any day of the month on show. */
  month: IsoDate;
}

const civil = (value: unknown): IsoDate | null => (isIsoDate(value) ? value : null);

/** The calendar of `value`: its month on show and its day focused; today when there is no value. */
export function anchorCalendar(
  value: unknown,
  constraints: DateConstraints,
  today: IsoDate = todayIsoDate(),
): CalendarAnchor {
  const date = civil(value);
  const focused = clampDate(date ?? today, constraints);
  return { value: date, focused, month: focused };
}

/**
 * The anchor to render for `value`. While the value is the one the anchor was derived from it is returned as it
 * is, so months the user browsed to stay on show; a value that changed from outside (a record loaded after the
 * picker mounted, a reset) moves the calendar to the new value. A picker that chooses a day itself records that
 * day as the anchor's value first, so its own choice never pulls the calendar back.
 */
export function followCalendarValue(
  anchor: CalendarAnchor,
  value: unknown,
  constraints: DateConstraints,
  today: IsoDate = todayIsoDate(),
): CalendarAnchor {
  return civil(value) === anchor.value ? anchor : anchorCalendar(value, constraints, today);
}

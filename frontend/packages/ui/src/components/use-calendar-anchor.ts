import { useState } from 'react';
import { anchorCalendar, followCalendarValue, type CalendarAnchor } from '../lib/calendar-anchor';
import type { DateConstraints, IsoDate } from '../lib/calendar';

/**
 * The month on show and the focused day of a date picker. They start on the picker's value and follow it when it
 * changes from outside, so the calendar never sits on another month than the field it belongs to; browsing months
 * and moving the focus leave the value alone.
 *
 * - `reopen(value)` re-derives both from `value` (a popover opening again);
 * - `moveTo(date)` shows `date`'s month and focuses it (an endpoint chosen, a reset);
 * - `choose(date)` records a day this picker picked itself as the value, to be called with the `onValueChange`
 *   that reports it, so the change coming back through `value` is not mistaken for an outside one.
 */
export function useCalendarAnchor(value: IsoDate | null | undefined, constraints: DateConstraints) {
  const [anchor, setAnchor] = useState<CalendarAnchor>(() => anchorCalendar(value, constraints));
  const current = followCalendarValue(anchor, value, constraints);
  // Derived state: React re-renders at once with the followed anchor, before anything is painted.
  if (current !== anchor) setAnchor(current);
  return {
    focused: current.focused,
    month: current.month,
    setFocused: (focused: IsoDate) => setAnchor((previous) => ({ ...previous, focused })),
    setMonth: (month: IsoDate) => setAnchor((previous) => ({ ...previous, month })),
    moveTo: (date: IsoDate) => setAnchor((previous) => ({ ...previous, focused: date, month: date })),
    reopen: (reopened: IsoDate | null | undefined) => setAnchor(anchorCalendar(reopened, constraints)),
    choose: (date: IsoDate) => setAnchor((previous) => ({ ...previous, value: date })),
  };
}

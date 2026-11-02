import { useEffect, useRef, useState } from 'react';
import { monthStart, msUntilNextZonedDay, zonedDate } from '@repo/shared/lib';

/** A business-date range, `start` and `end` inclusive (`YYYY-MM-DD`). */
export type BusinessDateRange = { start: string; end: string };

/**
 * The hotel's business date today, in its own time zone, that turns over at the hotel's midnight while the screen
 * stays open, instead of a date read once from the device when the page mounted.
 */
export function useHotelToday(timeZone: string): string {
  const [today, setToday] = useState(() => zonedDate(Date.now(), timeZone));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      setToday(zonedDate(Date.now(), timeZone));
      // A second past midnight, so the new date has surely begun; a sleeping tab catches up when it is shown again.
      timer = setTimeout(refresh, msUntilNextZonedDay(Date.now(), timeZone) + 1000);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    refresh();
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [timeZone]);
  return today;
}

/** A business date that is still the old [previous] day moves to [today]; a date the viewer picked stays. */
export const followDay = (date: string, previous: string, today: string) => (date === previous ? today : date);

/** A range that still ended on the old [previous] day moves its end to [today]; a range the viewer chose stays. */
export function followToday(range: BusinessDateRange, previous: string, today: string): BusinessDateRange {
  if (previous === today || range.end !== previous) return range;
  return { start: range.start === monthStart(previous) ? monthStart(today) : range.start, end: today };
}

/**
 * Screen state that starts from the hotel's [today] and moves on with [follow] (given the previous and the new date)
 * when the day turns over while the screen stays open; [follow] (a module-level function such as {@link followDay})
 * leaves a value the viewer chose as it is.
 */
export function useFollowingToday<T>(
  today: string,
  initial: (today: string) => T,
  follow: (value: T, previous: string, today: string) => T,
) {
  const [value, setValue] = useState<T>(() => initial(today));
  const seen = useRef(today);
  useEffect(() => {
    const previous = seen.current;
    seen.current = today;
    if (previous !== today) setValue((current) => follow(current, previous, today));
  }, [today, follow]);
  return [value, setValue] as const;
}

const monthToDate = (today: string): BusinessDateRange => ({ start: monthStart(today), end: today });

/** Month-to-date of [today] (or the [initial] range), whose end keeps following today until the viewer picks dates. */
export function useMonthToDate(today: string, initial: (today: string) => BusinessDateRange = monthToDate) {
  return useFollowingToday(today, initial, followToday);
}

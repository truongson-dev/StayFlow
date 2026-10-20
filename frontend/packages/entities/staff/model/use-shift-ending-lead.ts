import { useEffect, useState } from 'react';

/** ProcessTaskHoldersService warns this long before a work shift ends; every end-of-shift prompt uses the same lead. */
export const SHIFT_ENDING_LEAD_MS = 15 * 60_000;

/** True once the running work shift is within the lead of its end (or already past it). */
export const isWithinShiftEndingLead = (remainingMs: number) => remainingMs <= SHIFT_ENDING_LEAD_MS;

/**
 * Turns true when the running work shift reaches the lead of its end. It follows the live end: extending the shift
 * (a new `shiftEnd`) restarts the wait, and nothing runs while the app is in the background; the next foreground
 * measures again from the store's remaining time.
 */
export function useShiftEndingLead({
  shiftEnd,
  shiftRemainingMs,
  foreground,
}: {
  shiftEnd: string | null;
  shiftRemainingMs: () => number;
  foreground: boolean;
}) {
  const [due, setDue] = useState(false);
  useEffect(() => {
    setDue(false);
    if (!shiftEnd || !foreground) return;
    const wait = shiftRemainingMs() - SHIFT_ENDING_LEAD_MS;
    if (wait <= 0) {
      setDue(true);
      return;
    }
    const timer = setTimeout(() => setDue(true), wait);
    return () => clearTimeout(timer);
  }, [shiftRemainingMs, shiftEnd, foreground]);
  return due;
}

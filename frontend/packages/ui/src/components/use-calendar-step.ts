import { useState } from 'react';
import { stepBack, type CalendarStep } from '../lib/calendar-years';

const DAYS: CalendarStep = { name: 'days' };

/**
 * Which step of its calendar a date picker is on: the day grid, the year wheel or the month grid. The picker keeps
 * it, not the grid, because Escape and the system back button reach the picker (its popover surface) first.
 *
 * - `reset()` returns to the days (the popover opens again);
 * - `back()` goes one step toward the days and says so; on the days there is nothing to go back to and it returns
 *   `false`, which lets the same press close the popover.
 */
export function useCalendarStep() {
  const [step, setStep] = useState<CalendarStep>(DAYS);
  return {
    step,
    setStep,
    reset: () => setStep(DAYS),
    back: (): boolean => {
      if (step.name === 'days') return false;
      setStep(stepBack(step));
      return true;
    },
  };
}

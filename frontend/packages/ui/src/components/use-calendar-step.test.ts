import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { CalendarStep } from '../lib/calendar-years';

const state = vi.hoisted(() => ({ current: { name: 'days' } as CalendarStep, set: vi.fn() }));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useState: (initial: unknown) => [state.current ?? initial, state.set],
}));

import { useCalendarStep } from './use-calendar-step';

const on = (step: CalendarStep) => {
  state.current = step;
  return useCalendarStep();
};

beforeEach(() => {
  state.set.mockClear();
});

it('has nothing to go back to on the days, so the same press closes the popover', () => {
  expect(on({ name: 'days' }).back()).toBe(false);
  expect(state.set).not.toHaveBeenCalled();
});

it('goes back one step toward the days, keeping the wheel year from the months', () => {
  expect(on({ name: 'months', year: 1990 }).back()).toBe(true);
  expect(state.set).toHaveBeenLastCalledWith({ name: 'years', year: 1990 });
  expect(on({ name: 'years', year: 1990 }).back()).toBe(true);
  expect(state.set).toHaveBeenLastCalledWith({ name: 'days' });
});

it('returns to the days when the popover opens again', () => {
  on({ name: 'months', year: 1990 }).reset();
  expect(state.set).toHaveBeenLastCalledWith({ name: 'days' });
});

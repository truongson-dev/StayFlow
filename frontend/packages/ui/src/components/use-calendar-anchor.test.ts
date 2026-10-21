import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { CalendarAnchor } from '../lib/calendar-anchor';

// A one-cell state, so successive calls of the hook see what the earlier ones set, as renders of one picker do.
const cell = vi.hoisted(() => ({ anchor: undefined as unknown }));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useState: (initial: () => unknown) => {
    cell.anchor ??= initial();
    return [
      cell.anchor,
      (next: unknown) => {
        cell.anchor = typeof next === 'function' ? (next as (previous: unknown) => unknown)(cell.anchor) : next;
      },
    ];
  },
}));

import { useCalendarAnchor } from './use-calendar-anchor';

const picker = (value: string | null) => useCalendarAnchor(value, {});

beforeEach(() => {
  cell.anchor = undefined;
});

it('opens on the month and day of the value', () => {
  const calendar = picker('1990-12-17');
  expect(calendar.month).toBe('1990-12-17');
  expect(calendar.focused).toBe('1990-12-17');
});

it('moves to a value that changes from outside, wherever the calendar was browsed to', () => {
  picker('1990-12-17').setMonth('1991-03-01');
  expect(picker('1990-12-17').month).toBe('1991-03-01');
  const followed = picker('2051-06-10');
  expect(followed.month).toBe('2051-06-10');
  expect(followed.focused).toBe('2051-06-10');
  expect((cell.anchor as CalendarAnchor).value).toBe('2051-06-10');
});

it('keeps the calendar where the picker put it when its own choice comes back as the value', () => {
  const calendar = picker('1990-12-17');
  calendar.setMonth('1991-03-01');
  calendar.choose('1991-03-04');
  expect(picker('1991-03-04').month).toBe('1991-03-01');
});

import { expect, it } from 'vitest';
import { SHIFT_ENDING_LEAD_MS } from '@repo/entities/staff';
import { isShiftEndingDue } from './use-shift-ending';

const end = '2026-10-03T17:00:00+07:00';
const state = { shiftEnd: end, remainingMs: SHIFT_ENDING_LEAD_MS, heldCount: 2, dismissedEnd: null };

it('asks within the warning lead while tasks are still held', () => {
  expect(isShiftEndingDue(state)).toBe(true);
  expect(isShiftEndingDue({ ...state, remainingMs: 0 })).toBe(true);
  expect(isShiftEndingDue({ ...state, remainingMs: SHIFT_ENDING_LEAD_MS + 1 })).toBe(false);
  expect(isShiftEndingDue({ ...state, heldCount: 0 })).toBe(false);
  expect(isShiftEndingDue({ ...state, shiftEnd: null })).toBe(false);
});

it('stays hidden for the dismissed end and asks again once overtime moves it', () => {
  expect(isShiftEndingDue({ ...state, dismissedEnd: end })).toBe(false);
  expect(isShiftEndingDue({ ...state, shiftEnd: '2026-10-03T17:30:00+07:00', dismissedEnd: end })).toBe(true);
});

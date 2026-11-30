import { expect, it } from 'vitest';
import { workShiftRemainingMs, isWorkShiftActive, type MyWorkShiftSnapshot } from './staff.schema';

const state: MyWorkShiftSnapshot = {
  readStartedAt: 500,
  serverTime: '2026-10-10T00:00:00Z',
  durationOptions: [],
  shift: {
    id: 'shift',
    staffId: 'staff',
    accommodationId: 'hotel',
    startedAt: '2026-10-09T20:00:00Z',
    expectedEndAt: '2026-10-10T04:00:00Z',
    endedAt: null,
  },
};
it('uses server time and elapsed request time for duty independently of credentials', () => {
  expect(workShiftRemainingMs(state, 2500)).toBe(4 * 3600000 - 2000);
  expect(workShiftRemainingMs(state, 4 * 3600000 + 500)).toBe(0);
  expect(workShiftRemainingMs({ ...state, shift: { ...state.shift!, endedAt: state.serverTime } }, 500)).toBe(0);
  expect(workShiftRemainingMs(undefined, 500)).toBe(0);
  expect(isWorkShiftActive(state, 4 * 3600000)).toBe(false);
});

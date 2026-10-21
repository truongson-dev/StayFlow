import { describe, expect, it } from 'vitest';
import { formatWorkShiftRemaining, workShiftElapsedShare } from './work-shift-clock';

const HOUR = 3600000;
const shift = { startedAt: '2026-10-10T00:00:00Z', expectedEndAt: '2026-10-10T08:00:00Z' };

describe('work shift ring progress', () => {
  it('is the used share of the shift', () => {
    expect(workShiftElapsedShare(shift, 8 * HOUR)).toBe(0);
    expect(workShiftElapsedShare(shift, 6 * HOUR)).toBe(0.25);
    expect(workShiftElapsedShare(shift, 2 * HOUR)).toBe(0.75);
    expect(workShiftElapsedShare(shift, 0)).toBe(1);
  });

  it('stays inside 0..1 when the clock is before the start or after the end', () => {
    expect(workShiftElapsedShare(shift, 9 * HOUR)).toBe(0);
    expect(workShiftElapsedShare(shift, -HOUR)).toBe(1);
  });

  it('reads a shift without length or a bad clock as over rather than inventing progress', () => {
    expect(workShiftElapsedShare({ ...shift, expectedEndAt: shift.startedAt }, HOUR)).toBe(1);
    expect(workShiftElapsedShare({ startedAt: 'x', expectedEndAt: 'y' }, HOUR)).toBe(1);
    expect(workShiftElapsedShare(shift, Number.NaN)).toBe(1);
  });
});

describe('work shift remaining time', () => {
  it('rounds up to the minute and never goes negative', () => {
    expect(formatWorkShiftRemaining(4 * HOUR + 33 * 60000)).toBe('04:33');
    expect(formatWorkShiftRemaining(4 * HOUR + 32 * 60000 + 1)).toBe('04:33');
    expect(formatWorkShiftRemaining(1)).toBe('00:01');
    expect(formatWorkShiftRemaining(0)).toBe('00:00');
    expect(formatWorkShiftRemaining(-5000)).toBe('00:00');
    expect(formatWorkShiftRemaining(12 * HOUR)).toBe('12:00');
  });
});

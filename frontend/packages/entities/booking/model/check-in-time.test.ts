import { describe, expect, it } from 'vitest';
import { defaultCheckInTime } from './check-in-time';

const zone = 'Asia/Ho_Chi_Minh';

describe('defaultCheckInTime (B86)', () => {
  it('keeps the standard check-in before it and for another date', () => {
    // 09:20 local on 2026-10-04.
    const morning = '2026-10-04T02:20:00Z';
    expect(defaultCheckInTime('2026-10-04', '14:00', morning, zone)).toBe('14:00');
    expect(defaultCheckInTime('2026-10-05', '14:00', morning, zone)).toBe('14:00');
  });

  it('starts today past the standard time at now rounded up to the next quarter hour', () => {
    // 16:07 local.
    expect(defaultCheckInTime('2026-10-04', '14:00', '2026-10-04T09:07:00Z', zone)).toBe('16:15');
    // On a quarter it stays there; 13:50 rounds to 14:00, the standard time itself.
    expect(defaultCheckInTime('2026-10-04', '14:00', '2026-10-04T09:30:00Z', zone)).toBe('16:30');
    expect(defaultCheckInTime('2026-10-04', '14:00', '2026-10-04T06:50:00Z', zone)).toBe('14:00');
    expect(defaultCheckInTime('2026-10-04', '14:00', '2026-10-04T06:52:00Z', zone)).toBe('14:00');
    expect(defaultCheckInTime('2026-10-04', '14:00', '2026-10-04T07:01:00Z', zone)).toBe('14:15');
  });

  it('keeps the current minute when rounding would pass midnight', () => {
    // 23:52 local.
    expect(defaultCheckInTime('2026-10-04', '14:00', '2026-10-04T16:52:00Z', zone)).toBe('23:52');
    // 23:40 local rounds to 23:45.
    expect(defaultCheckInTime('2026-10-04', '14:00', '2026-10-04T16:40:00Z', zone)).toBe('23:45');
  });
});

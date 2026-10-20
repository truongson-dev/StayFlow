import { describe, expect, it } from 'vitest';
import { startWorkShiftInputSchema } from './start-work-shift';

describe('start work shift input', () => {
  it('accepts presets, resume and every custom half hour from 1 to 12 hours', () => {
    for (const durationHours of [4, 8, 12]) {
      expect(startWorkShiftInputSchema.parse({ durationHours })).toEqual({ durationHours });
    }
    expect(startWorkShiftInputSchema.parse({ resume: true })).toEqual({ resume: true });
    for (let durationMinutes = 60; durationMinutes <= 720; durationMinutes += 30) {
      expect(startWorkShiftInputSchema.parse({ durationMinutes })).toEqual({ durationMinutes });
    }
  });

  it('rejects unsupported duration, mixed units and duration while resuming', () => {
    const invalid = [
      {},
      { durationHours: 6 },
      { durationHours: 4, durationMinutes: 240 },
      { resume: true, durationMinutes: 390 },
      { resume: true, durationHours: 4 },
      ...[-30, 0, 30, 59, 61, 75, 390.5, 719, 721, 750, 1440, Infinity, NaN, '390'].map((durationMinutes) => ({
        durationMinutes,
      })),
    ];
    for (const input of invalid) expect(startWorkShiftInputSchema.safeParse(input).success).toBe(false);
  });
});

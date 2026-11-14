import { describe, expect, it } from 'vitest';
import { inferredPreset, presetRange } from './report-period';

describe('owner dashboard report periods', () => {
  it('builds the current month without extending past the hotel business date', () => {
    expect(presetRange('2026-11-13', 'thisMonth')).toEqual({ start: '2026-11-01', end: '2026-11-13' });
  });

  it('builds the previous month across a year boundary', () => {
    expect(presetRange('2026-01-08', 'lastMonth')).toEqual({ start: '2025-12-01', end: '2025-12-31' });
  });

  it('builds the rolling 30-day source revenue period', () => {
    expect(presetRange('2026-11-13', 'last30')).toEqual({ start: '2026-10-15', end: '2026-11-13' });
  });

  it('recognizes presets while preserving a genuinely custom range', () => {
    expect(
      inferredPreset('2026-11-13', {
        mode: 'range',
        range: { start: '2026-11-07', end: '2026-11-13' },
      }),
    ).toBe('last7');
    expect(
      inferredPreset('2026-11-13', {
        mode: 'range',
        range: { start: '2026-10-04', end: '2026-10-22' },
      }),
    ).toBe('custom');
  });
});

import { describe, expect, it } from 'vitest';
import {
  analyticsPresets,
  analyticsQuery,
  asWholeDays,
  defaultAnalyticsRange,
  isPreset,
  isWholeDays,
  presetRange,
  type AnalyticsRange,
} from './index';

const zone = 'Asia/Ho_Chi_Minh';
const range = (startDate: string, startTime: string, endDate: string, endTime: string): AnalyticsRange => ({
  startDate,
  startTime,
  endDate,
  endTime,
});

describe('analytics range', () => {
  it('opens on the ninety days ending today, from midnight to the last minute', () => {
    expect(defaultAnalyticsRange('2026-09-25')).toEqual(range('2026-06-28', '00:00', '2026-09-25', '23:59'));
  });

  it('builds each quick choice as whole days of the hotel', () => {
    expect(analyticsPresets).toEqual(['TODAY', 'LAST_7', 'LAST_30', 'THIS_MONTH', 'LAST_MONTH']);
    const today = '2026-11-10';
    expect(presetRange('TODAY', today)).toEqual(range(today, '00:00', today, '23:59'));
    expect(presetRange('LAST_7', today)).toEqual(range('2026-11-04', '00:00', today, '23:59'));
    expect(presetRange('LAST_30', today)).toEqual(range('2026-10-12', '00:00', today, '23:59'));
    expect(presetRange('THIS_MONTH', today)).toEqual(range('2026-11-01', '00:00', today, '23:59'));
    expect(presetRange('LAST_MONTH', today)).toEqual(range('2026-10-01', '00:00', '2026-10-31', '23:59'));
  });

  it('takes last month across a year end and a short February', () => {
    expect(presetRange('LAST_MONTH', '2027-01-05')).toEqual(range('2026-12-01', '00:00', '2026-12-31', '23:59'));
    expect(presetRange('LAST_MONTH', '2028-03-01')).toEqual(range('2028-02-01', '00:00', '2028-02-29', '23:59'));
  });

  it('knows which quick choice a range is, and that none is when a time was changed', () => {
    const today = '2026-11-10';
    expect(isPreset(presetRange('LAST_7', today), 'LAST_7', today)).toBe(true);
    expect(isPreset({ ...presetRange('LAST_7', today), startTime: '06:00' }, 'LAST_7', today)).toBe(false);
    expect(isPreset(presetRange('LAST_7', today), 'LAST_30', today)).toBe(false);
  });

  it('writes the first and the last included minute as UTC instants of the hotel zone', () => {
    expect(analyticsQuery(range('2026-11-01', '00:00', '2026-11-10', '23:59'), zone)).toEqual({
      from: '2026-10-31T17:00:00.000Z',
      to: '2026-11-10T16:59:00.000Z',
    });
    expect(analyticsQuery(range('2026-11-01', '18:00', '2026-11-02', '06:00'), 'UTC')).toEqual({
      from: '2026-11-01T18:00:00.000Z',
      to: '2026-11-02T06:00:00.000Z',
    });
  });

  it('reads times away for the tab that works per date', () => {
    const picked = range('2026-11-01', '18:00', '2026-11-02', '06:00');
    expect(isWholeDays(picked)).toBe(false);
    expect(asWholeDays(picked)).toEqual(range('2026-11-01', '00:00', '2026-11-02', '23:59'));
    expect(isWholeDays(asWholeDays(picked))).toBe(true);
  });
});

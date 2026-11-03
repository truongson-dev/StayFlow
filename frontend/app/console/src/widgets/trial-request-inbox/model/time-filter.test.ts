import { describe, expect, it } from 'vitest';
import { trialTimeRange, trialPreferencesSchema, defaultTrialPreferences } from './time-filter';
describe('trial status date filters', () => {
  it('reads older saved settings without resetting their selected view or dates', () => {
    const older = { ...defaultTrialPreferences, view: 'kanban', common: { preset: 'ALL' }, mine: true };
    expect(trialPreferencesSchema.parse(older)).toMatchObject({
      view: 'kanban',
      common: { preset: 'ALL' },
    });
    expect(trialPreferencesSchema.parse(older)).not.toHaveProperty('mine');
  });
  it('inherits the common range, while open work remains unbounded by default', () => {
    const args = [defaultTrialPreferences.common, '2026-10-18', 'Asia/Ho_Chi_Minh'] as const;
    expect(trialTimeRange(defaultTrialPreferences.columns.OPEN, ...args)).toEqual({});
    expect(trialTimeRange(defaultTrialPreferences.columns.COMPLETED, ...args)).toEqual({
      from: '2026-09-30T17:00:00.000Z',
      to: '2026-10-31T17:00:00.000Z',
    });
  });
  it('includes today and the preceding six days, across a daylight-saving boundary', () => {
    expect(trialTimeRange({ preset: 'WEEK' }, { preset: 'ALL' }, '2026-03-10', 'America/New_York')).toEqual({
      from: '2026-03-04T05:00:00.000Z',
      to: '2026-03-11T04:00:00.000Z',
    });
  });
  it('makes the selected end day inclusive and rejects invalid saved settings', () => {
    expect(
      trialTimeRange(
        { preset: 'CUSTOM', start: '2026-10-01', end: '2026-10-01' },
        { preset: 'ALL' },
        '2026-10-18',
        'Asia/Ho_Chi_Minh',
      ),
    ).toEqual({ from: '2026-09-30T17:00:00.000Z', to: '2026-10-01T17:00:00.000Z' });
    expect(
      trialPreferencesSchema.safeParse({
        ...defaultTrialPreferences,
        common: { preset: 'CUSTOM', start: '2026-10-02', end: '2026-10-01' },
      }).success,
    ).toBe(false);
    expect(
      trialPreferencesSchema.safeParse({ ...defaultTrialPreferences, common: { preset: 'INHERIT' } }).success,
    ).toBe(false);
  });
});

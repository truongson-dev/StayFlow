import { expect, it } from 'vitest';
import { activityCustomRange, activityPresetRange } from './activity-date-range';

const zone = 'Asia/Ho_Chi_Minh';

it('uses hotel calendar boundaries for presets whatever the device zone', () => {
  // 18:00 UTC on 12/09 is already 01:00 on 13/09 at the hotel.
  const now = new Date('2026-09-12T18:00:00Z');
  expect(activityPresetRange('today', zone, now)).toEqual({
    from: '2026-09-12T17:00:00.000Z',
    until: '2026-09-13T17:00:00.000Z',
  });
  expect(activityPresetRange('yesterday', zone, now)).toEqual({
    from: '2026-09-11T17:00:00.000Z',
    until: '2026-09-12T17:00:00.000Z',
  });
  expect(activityPresetRange('week', zone, now)).toEqual({
    from: '2026-09-06T17:00:00.000Z',
    until: '2026-09-13T17:00:00.000Z',
  });
  expect(activityPresetRange('all', zone, now)).toEqual({});
});
it('includes the whole final hotel day and allows one-day ranges', () => {
  expect(activityCustomRange('2026-09-12', '2026-09-12', zone)).toEqual({
    from: '2026-09-11T17:00:00.000Z',
    until: '2026-09-12T17:00:00.000Z',
  });
  expect(activityCustomRange('2026-09-13', '2026-09-12', zone)).toBeUndefined();
  expect(activityCustomRange('', '', zone)).toBeUndefined();
});

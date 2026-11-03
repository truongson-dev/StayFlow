import { describe, expect, it } from 'vitest';
import { followDay, followToday } from './hotel-today';

describe('hotel today', () => {
  it('moves a default month-to-date window into the next accounting month without retaining the old month', () => {
    expect(followToday({ start: '2026-09-01', end: '2026-09-30' }, '2026-09-30', '2026-10-01')).toEqual({
      start: '2026-10-01',
      end: '2026-10-01',
    });
    expect(followToday({ start: '2026-08-15', end: '2026-09-30' }, '2026-09-30', '2026-10-01')).toEqual({
      start: '2026-08-15',
      end: '2026-10-01',
    });
  });
  it('moves a range that ended on the old day to the new day', () => {
    expect(followToday({ start: '2026-10-01', end: '2026-10-04' }, '2026-10-04', '2026-10-05')).toEqual({
      start: '2026-10-01',
      end: '2026-10-05',
    });
  });

  it('keeps a range the viewer chose, and keeps the same range object when the day has not turned', () => {
    const chosen = { start: '2026-09-01', end: '2026-09-30' };
    expect(followToday(chosen, '2026-10-04', '2026-10-05')).toBe(chosen);
    const current = { start: '2026-10-01', end: '2026-10-05' };
    expect(followToday(current, '2026-10-05', '2026-10-05')).toBe(current);
  });

  it('moves a date that was still the old day to the new day, and keeps a date the viewer picked', () => {
    expect(followDay('2026-10-04', '2026-10-04', '2026-10-05')).toBe('2026-10-05');
    expect(followDay('2026-09-28', '2026-10-04', '2026-10-05')).toBe('2026-09-28');
  });
});

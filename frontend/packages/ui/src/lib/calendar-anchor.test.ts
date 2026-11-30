import { describe, expect, it } from 'vitest';
import { anchorCalendar, followCalendarValue, type CalendarAnchor } from './calendar-anchor';

const today = '2025-12-17';

describe('calendar anchor', () => {
  it('opens on the value: its month on show and its day focused', () => {
    expect(anchorCalendar('2026-05-05', {}, today)).toEqual({
      value: '2026-05-05',
      focused: '2026-05-05',
      month: '2026-05-05',
    });
  });

  it('opens on today when there is no value, or one that is not a civil date', () => {
    const empty = { value: null, focused: today, month: today };
    expect(anchorCalendar(null, {}, today)).toEqual(empty);
    expect(anchorCalendar(undefined, {}, today)).toEqual(empty);
    expect(anchorCalendar('05/05/2026', {}, today)).toEqual(empty);
  });

  it('keeps the focused day inside min and max', () => {
    expect(anchorCalendar('2026-05-05', { max: '2026-01-31' }, today).focused).toBe('2026-01-31');
    expect(anchorCalendar(null, { min: '2026-03-01' }, today).month).toBe('2026-03-01');
  });
});

describe('a calendar that follows its value', () => {
  const onDecember: CalendarAnchor = anchorCalendar('2025-12-17', {}, today);

  it('leaves the month alone while the value is the one it opened on', () => {
    expect(followCalendarValue(onDecember, '2025-12-17', {}, today)).toBe(onDecember);
    expect(followCalendarValue({ ...onDecember, month: '2026-02-17' }, '2025-12-17', {}, today).month).toBe(
      '2026-02-17',
    );
  });

  it('moves to the month of a value that changed from outside, as in the QA picture (field 05/05/2026, grid on 12/2025)', () => {
    const followed = followCalendarValue(onDecember, '2026-05-05', {}, today);
    expect(followed).toEqual({ value: '2026-05-05', focused: '2026-05-05', month: '2026-05-05' });
  });

  it('follows a value that was cleared, or became invalid, back to today', () => {
    const onMay = anchorCalendar('2026-05-05', {}, today);
    expect(followCalendarValue(onMay, null, {}, today)).toEqual({ value: null, focused: today, month: today });
    expect(followCalendarValue(onMay, 'x', {}, today).value).toBeNull();
  });

  it('does not pull the month back when the value is the day this picker just chose', () => {
    const browsing: CalendarAnchor = { value: '2025-12-17', focused: '2026-07-04', month: '2026-07-01' };
    const chosen: CalendarAnchor = { ...browsing, value: '2026-07-04' };
    expect(followCalendarValue(chosen, '2026-07-04', {}, today)).toBe(chosen);
  });

  it('clamps the followed day into min and max', () => {
    expect(followCalendarValue(onDecember, '2026-05-05', { max: '2026-02-01' }, today).focused).toBe('2026-02-01');
  });
});

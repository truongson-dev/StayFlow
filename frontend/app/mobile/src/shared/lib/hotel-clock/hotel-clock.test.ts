import { expect, it } from 'vitest';
import { hotelClock } from './index';

// 2026-10-03T18:30Z is 04/10 01:30 at a Da Nang hotel, still 03/10 for a device in Seoul or New York.
const instant = '2026-10-03T18:30:00Z';

it('reads one date format on the hotel wall clock, whatever the device zone', () => {
  const clock = hotelClock('vi-VN', 'Asia/Ho_Chi_Minh');
  expect(clock.formatDate(instant)).toBe('04/10/2026');
  expect(clock.formatDate(instant, false)).toBe('04/10');
  expect(clock.formatClock(instant)).toBe('01:30');
  expect(clock.formatDateTime(instant)).toBe('01:30 04/10/2026');
  expect(clock.formatDateTime(instant, false)).toBe('01:30 04/10');
  expect(clock.hotelDay(instant)).toBe('2026-10-04');
});

it('keeps the reader language for separators and the hotel zone for the day', () => {
  const clock = hotelClock('en-GB', 'America/New_York');
  expect(clock.formatDateTime(instant)).toBe('14:30 03/10/2026');
  expect(clock.hotelDay(instant)).toBe('2026-10-03');
});

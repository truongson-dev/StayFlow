import { expect, it } from 'vitest';
import { formatDate, formatDateTime, formatDayTime, formatLoadedAt } from './date-time';

it('writes an instant as HH:mm dd/MM/yyyy on the hotel clock', () => {
  // 23:05 UTC is 06:05 the next morning in Hồ Chí Minh City.
  expect(formatDateTime('2026-09-24T23:05:00Z', 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('06:05 25/09/2026');
  expect(formatDateTime('2026-09-25T13:30:00.123+07:00', 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('13:30 25/09/2026');
});

it('R7-04: drops the year from the compact date-time of a dense column', () => {
  expect(formatDateTime('2026-09-24T23:05:00Z', 'vi-VN', 'Asia/Ho_Chi_Minh', false)).toBe('06:05 25/09');
  expect(formatDateTime(null, 'vi-VN', 'Asia/Ho_Chi_Minh', false)).toBe('—');
});

it('writes the hotel calendar day of an instant as dd/MM/yyyy', () => {
  expect(formatDate('2026-09-24T23:05:00Z', 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('25/09/2026');
});

it('writes an instant inside a sentence as dd/MM, HH:mm on the hotel clock', () => {
  expect(formatDayTime('2026-10-26T05:00:00Z', 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('26/10, 12:00');
  expect(formatDayTime('2026-10-24T23:05:00Z', 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('25/10, 06:05');
  expect(formatDayTime(null, 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('—');
});

it('shows a dash without an instant', () => {
  expect(formatDateTime(null, 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('—');
  expect(formatDate(undefined, 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('—');
});

it('writes the load time of a list as HH:mm in the given zone, and nothing before it has loaded', () => {
  expect(formatLoadedAt(Date.parse('2026-09-24T23:05:00Z'), 'Asia/Ho_Chi_Minh')).toBe('06:05');
  expect(formatLoadedAt(0, 'Asia/Ho_Chi_Minh')).toBeUndefined();
});

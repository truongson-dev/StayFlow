import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  formatZonedDate,
  formatBusinessDate,
  formatBusinessDayHeader,
  formatBusinessMonth,
  formatZonedDateTime,
  formatZonedTimeDate,
  monthStart,
  msUntilNextZonedDay,
  zonedDate,
  zonedDayStart,
  zonedInstant,
  zonedTime,
} from './business-date';

describe('business dates', () => {
  it('reads the business date and time in the accommodation zone', () => {
    expect(zonedDate('2026-09-24T18:30:00Z', 'Asia/Ho_Chi_Minh')).toBe('2026-09-25');
    expect(zonedTime('2026-09-24T18:30:00Z', 'Asia/Ho_Chi_Minh')).toBe('01:30');
    expect(zonedDate('2026-09-24T18:30:00Z', 'UTC')).toBe('2026-09-24');
  });

  it('builds an instant with the zone offset', () => {
    expect(zonedInstant('2026-09-25', '14:00', 'Asia/Ho_Chi_Minh')).toBe('2026-09-25T14:00:00+07:00');
    expect(zonedInstant('2026-01-15', '12:00', 'Europe/Berlin')).toBe('2026-01-15T12:00:00+01:00');
    expect(zonedInstant('2026-07-15', '12:00', 'Europe/Berlin')).toBe('2026-07-15T12:00:00+02:00');
    expect(Date.parse(zonedInstant('2026-09-25', '14:00', 'Asia/Ho_Chi_Minh'))).toBe(
      Date.parse('2026-09-25T07:00:00Z'),
    );
  });

  it('moves and counts calendar days across month and year ends', () => {
    expect(addDays('2026-09-30', 1)).toBe('2026-10-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-25', 13)).toBe('2027-01-07');
    expect(() => addDays('25/09/2026', 1)).toThrow(RangeError);
    expect(daysBetween('2026-09-25', '2026-10-09')).toBe(14);
    expect(daysBetween('2026-10-09', '2026-09-25')).toBe(-14);
  });

  it('finds the midnight of a business date in the accommodation zone', () => {
    expect(zonedDayStart('2026-09-25', 'Asia/Ho_Chi_Minh')).toBe('2026-09-24T17:00:00.000Z');
    expect(zonedDayStart('2026-09-25', 'UTC')).toBe('2026-09-25T00:00:00.000Z');
    // Daylight saving: New York is UTC-4 in summer and UTC-5 in winter.
    expect(zonedDayStart('2026-07-01', 'America/New_York')).toBe('2026-07-01T04:00:00.000Z');
    expect(zonedDayStart('2026-12-01', 'America/New_York')).toBe('2026-12-01T05:00:00.000Z');
    expect(zonedDate(zonedDayStart('2026-09-25', 'Asia/Ho_Chi_Minh'), 'Asia/Ho_Chi_Minh')).toBe('2026-09-25');
  });

  it('writes an instant as dd/MM/yyyy HH:mm on the hotel clock, 24-hour and without seconds', () => {
    // 23:05:59 UTC is 06:05 the next morning in Hồ Chí Minh City and still the evening before in New York.
    const instant = '2026-09-24T23:05:59Z';
    expect(formatZonedDateTime(instant, 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('25/09/2026 06:05');
    expect(formatZonedDateTime(instant, 'en-GB', 'Asia/Ho_Chi_Minh')).toBe('25/09/2026 06:05');
    expect(formatZonedDateTime(instant, 'vi-VN', 'America/New_York')).toBe('24/09/2026 19:05');
    expect(formatZonedDateTime('2026-09-25T13:30:00.123+07:00', 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('25/09/2026 13:30');
    expect(formatZonedDateTime(Date.parse(instant), 'ko-KR', 'Asia/Ho_Chi_Minh')).toBe('2026. 09. 25. 06:05');
    expect(formatZonedDate(new Date(instant), 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('25/09/2026');
  });

  it('drops only the year and its separator from the compact date', () => {
    const instant = '2026-09-24T23:05:00Z';
    expect(formatZonedDate(instant, 'vi-VN', 'Asia/Ho_Chi_Minh', false)).toBe('25/09');
    expect(formatZonedDate(instant, 'en-GB', 'Asia/Ho_Chi_Minh', false)).toBe('25/09');
    expect(formatZonedDate(instant, 'ko-KR', 'Asia/Ho_Chi_Minh', false)).toBe('09. 25.');
    expect(formatZonedDateTime(instant, 'vi-VN', 'Asia/Ho_Chi_Minh', false)).toBe('25/09 06:05');
  });

  it('starts the month of a business date', () => {
    expect(monthStart('2026-09-25')).toBe('2026-09-01');
  });

  it('R5-10: writes the time first, then the date, on the hotel clock', () => {
    const instant = '2026-09-24T23:05:00Z';
    expect(formatZonedTimeDate(instant, 'vi-VN', 'Asia/Ho_Chi_Minh')).toBe('06:05 25/09/2026');
    expect(formatZonedTimeDate(instant, 'en-GB', 'Asia/Ho_Chi_Minh')).toBe('06:05 25/09/2026');
    expect(formatZonedTimeDate(instant, 'vi-VN', 'Asia/Ho_Chi_Minh', false)).toBe('06:05 25/09');
  });

  it('R5-10: writes a business date without moving it to another day', () => {
    expect(formatBusinessDate('2026-10-05', 'vi-VN')).toBe('05/10/2026');
    expect(formatBusinessDate('2026-10-05', 'en-GB')).toBe('05/10/2026');
    expect(formatBusinessDate('2026-10-05', 'vi-VN', false)).toBe('05/10');
    expect(() => formatBusinessDate('2026-10', 'vi-VN')).toThrow(RangeError);
  });

  it('R5-10: heads a day column with the short weekday and dd/MM', () => {
    expect(formatBusinessDayHeader('2026-10-05', 'vi-VN')).toBe('T2 05/10');
    expect(formatBusinessDayHeader('2026-10-04', 'vi-VN')).toBe('CN 04/10');
    expect(formatBusinessDayHeader('2026-10-05', 'en-GB')).toBe('Mon 05/10');
    expect(formatBusinessDayHeader('2026-10-05', 'vi-VN', true)).toBe('T2 05/10/2026');
  });

  it('R5-10: names a month with a capital letter', () => {
    expect(formatBusinessMonth('2026-09-01', 'vi-VN')).toBe('Tháng 9/2026');
    expect(formatBusinessMonth('2026-12-31', 'vi-VN')).toBe('Tháng 12/2026');
    expect(formatBusinessMonth('2026-09-01', 'en-GB')).toBe('September 2026');
    expect(formatBusinessMonth('2026-09-01', 'ko-KR')).toBe('2026년 9월');
  });

  it('counts down to the next midnight on the hotel clock, not the device clock', () => {
    // 16:30 UTC is 23:30 in Hồ Chí Minh City: its day turns over in 30 minutes, while UTC still has 7.5 hours to go.
    const instant = Date.parse('2026-10-04T16:30:00Z');
    expect(msUntilNextZonedDay(instant, 'Asia/Ho_Chi_Minh')).toBe(30 * 60_000);
    expect(msUntilNextZonedDay(instant, 'UTC')).toBe(7.5 * 3_600_000);
    expect(zonedDate(instant + msUntilNextZonedDay(instant, 'Asia/Ho_Chi_Minh'), 'Asia/Ho_Chi_Minh')).toBe(
      '2026-10-05',
    );
  });
});

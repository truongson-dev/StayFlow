import { expect, it } from 'vitest';
import { walkInDefaultDeparture, walkInDeparture } from './departure';

const zone = 'Asia/Ho_Chi_Minh';
// 10:00 on 4 October 2026 in Ho Chi Minh City.
const now = Date.parse('2026-10-04T03:00:00Z');

it('accepts a departure on the hotel clock after now', () => {
  expect(walkInDeparture('2026-10-05', '12:00', zone, now)).toEqual({
    checkOut: '2026-10-05T12:00:00+07:00',
    problem: null,
  });
});

it('explains a departure that is already past instead of waiting for availability', () => {
  expect(walkInDeparture('2026-10-03', '12:00', zone, now).problem).toBe('past');
  expect(walkInDeparture('2026-10-04', '09:59', zone, now).problem).toBe('past');
  expect(walkInDeparture('2026-10-04', '10:00', zone, now).problem).toBe('past');
  expect(walkInDeparture('2026-10-04', '10:01', zone, now).problem).toBeNull();
});

it('asks for a time when none is entered', () => {
  expect(walkInDeparture('2026-10-05', '', zone, now)).toEqual({ checkOut: '', problem: 'missing' });
});

it('starts an hourly walk-in today with a time to enter and a day or overnight stay on the leaving date', () => {
  expect(walkInDefaultDeparture('HOUR', '2026-10-06', '2026-10-04', '12:00')).toEqual({ date: '2026-10-04', time: '' });
  expect(walkInDefaultDeparture('DAY', '2026-10-06', '2026-10-04', '12:00')).toEqual({
    date: '2026-10-06',
    time: '12:00',
  });
  expect(walkInDefaultDeparture('OVERNIGHT', undefined, '2026-10-04', '11:00')).toEqual({
    date: '2026-10-05',
    time: '11:00',
  });
});

import { expect, it } from 'vitest';
import { arrivalBack, arrivalBookingRoom, manualArrivalRoute } from './arrival-entry';

const forRoom = { id: 'booking', bookingRoomId: 'booking-room', roomId: 'room' };

it('leads "Nhập tay" into the booking room the arrival was started for', () => {
  const room = arrivalBookingRoom(forRoom, 'booking', true);
  expect(room).toEqual({ id: 'booking', bookingRoomId: 'booking-room' });
  expect(manualArrivalRoute(room, forRoom.roomId, true)).toEqual({
    name: 'manual-check-in',
    id: 'booking',
    bookingRoomId: 'booking-room',
  });
});

it('leads "Nhập tay" to the booking search when no booking room is being received and bookings can be received', () => {
  expect(manualArrivalRoute(arrivalBookingRoom({ roomId: 'room' }, null, true), 'room', true)).toEqual({
    name: 'manual-search',
    roomId: 'room',
  });
  expect(manualArrivalRoute(null, undefined, true)).toEqual({ name: 'manual-search', roomId: undefined });
});

it('leads "Nhập tay" into a walk-in where bookings are not received, such as an external PMS hotel', () => {
  expect(manualArrivalRoute(null, 'room', false)).toEqual({ name: 'manual-walk-in', roomId: 'room' });
  expect(manualArrivalRoute(null, undefined, false)).toEqual({ name: 'manual-walk-in', roomId: undefined });
});

it('never searches bookings for a booking room: the booking is already known', () => {
  const room = arrivalBookingRoom(forRoom, 'booking', true);
  expect(manualArrivalRoute(room, 'room', true).name).toBe('manual-check-in');
  expect(manualArrivalRoute(room, 'room', false).name).toBe('manual-check-in');
});

it('drops the booking room once the desk works with another booking or may not check in', () => {
  expect(arrivalBookingRoom(forRoom, 'other', true)).toBeNull();
  expect(arrivalBookingRoom(forRoom, null, true)).toBeNull();
  expect(arrivalBookingRoom(forRoom, 'booking', false)).toBeNull();
  expect(arrivalBookingRoom({ id: 'booking' }, 'booking', true)).toBeNull();
});

it('steps back one level at a time: lookup, then group, then the code entry, then out of the screen', () => {
  expect(arrivalBack({ lookupOpen: true, group: true, method: 'code' })).toBe('lookup');
  expect(arrivalBack({ lookupOpen: false, group: true, method: 'code' })).toBe('group');
  expect(arrivalBack({ lookupOpen: false, group: false, method: 'code' })).toBe('choice');
  expect(arrivalBack({ lookupOpen: false, group: false, method: null })).toBeNull();
});

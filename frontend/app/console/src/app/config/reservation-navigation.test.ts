import { expect, it } from 'vitest';
import { reservationIdFromPath, reservationPath, reservationStatusFromSearch } from './reservation-navigation';

it('round trips opaque stay IDs without confusing the collection or Booking paths', () => {
  const id = 'stay:101/guest group';
  expect(reservationIdFromPath(reservationPath(id))).toBe(id);
  expect(reservationIdFromPath('/hotel/reservations')).toBeUndefined();
  expect(reservationIdFromPath('/hotel/bookings/stay')).toBeUndefined();
  expect(reservationIdFromPath('/hotel/reservations/%invalid')).toBeUndefined();
  expect(reservationIdFromPath('/hotel/reservations/')).toBeUndefined();
});

it('accepts only the declared operational deep link filters', () => {
  expect(reservationStatusFromSearch('overdue')).toBe('overdue');
  expect(reservationStatusFromSearch('due-out')).toBe('due-out');
  for (const value of ['CHECKED_IN', 'ready', '', null, undefined])
    expect(reservationStatusFromSearch(value)).toBe('all');
});

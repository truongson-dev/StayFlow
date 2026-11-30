import { expect, it } from 'vitest';
import { arrivalCandidates, groupBookingMatch, phoneDecides } from './group-booking';

const booking = (id: string, status: 'HOLD' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT', pendingRoomCount = 0) => ({
  id,
  status,
  pendingRoomCount,
});
const found = (...items: ReturnType<typeof booking>[]) => arrivalCandidates({ items, hasNext: false });
const none = found();

it('keeps only the bookings that still await arrival', () => {
  expect(found(booking('bk-1', 'CONFIRMED')).ids).toEqual(['bk-1']);
  expect(found(booking('old', 'CHECKED_OUT'), booking('bk-2', 'HOLD')).ids).toEqual(['bk-2']);
  expect(found(booking('in', 'CHECKED_IN'), booking('rest', 'CHECKED_IN', 2)).ids).toEqual(['rest']);
  expect(arrivalCandidates({ items: [booking('a', 'HOLD')], hasNext: true })).toEqual({ ids: ['a'], complete: false });
});

it('links the one booking the phone finds, whatever the name finds', () => {
  expect(groupBookingMatch(found(booking('bk-1', 'CONFIRMED')), undefined)).toBe('bk-1');
  expect(groupBookingMatch(found(booking('bk-1', 'CONFIRMED')), found(booking('other', 'CONFIRMED')))).toBe('bk-1');
});

it('falls back to the name only when there is no phone or it finds nothing', () => {
  expect(phoneDecides(undefined)).toBe(false);
  expect(phoneDecides(none)).toBe(false);
  expect(groupBookingMatch(undefined, found(booking('ota', 'CONFIRMED')))).toBe('ota');
  expect(groupBookingMatch(none, found(booking('ota', 'CONFIRMED')))).toBe('ota');
  expect(groupBookingMatch(found(booking('out', 'CHECKED_OUT')), found(booking('ota', 'HOLD')))).toBe('ota');
});

it('leaves the choice to the desk when none or several bookings could be it', () => {
  expect(groupBookingMatch(undefined, undefined)).toBeNull();
  expect(groupBookingMatch(none, none)).toBeNull();
  expect(groupBookingMatch(undefined, found(booking('a', 'CONFIRMED'), booking('b', 'CONFIRMED')))).toBeNull();
  // Several bookings under one phone are not narrowed down by a name.
  const twoByPhone = found(booking('a', 'CONFIRMED'), booking('b', 'CONFIRMED'));
  expect(phoneDecides(twoByPhone)).toBe(true);
  expect(groupBookingMatch(twoByPhone, found(booking('a', 'CONFIRMED')))).toBeNull();
  // More matches than one page: the first page alone never proves a unique booking.
  const truncated = arrivalCandidates({ items: [booking('a', 'CONFIRMED')], hasNext: true });
  expect(phoneDecides(truncated)).toBe(true);
  expect(groupBookingMatch(truncated, undefined)).toBeNull();
  expect(groupBookingMatch(undefined, truncated)).toBeNull();
});

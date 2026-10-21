import { describe, expect, it } from 'vitest';
import type { BookingDetail, BookingStatus, BookingSummary } from '@repo/entities/booking';
import {
  BOOKED_ARRIVAL_LIMIT,
  BOOKED_ARRIVAL_STATUSES,
  bookedArrivalRooms,
  bookedArrivalSearch,
  bookedArrivals,
} from './booked-arrival';

const summary = (
  id: string,
  status: BookingStatus,
  pendingRoomCount: number | undefined,
  checkIn = '2026-11-01T05:00:00Z',
) => ({ id, code: `BK-${id}`, status, pendingRoomCount, checkIn }) as BookingSummary;

describe('the bookings offered when a guest is received by hand', () => {
  it('are searched by text of at least two characters', () => {
    expect(bookedArrivalSearch(' a ')).toBeNull();
    expect(bookedArrivalSearch('')).toBeNull();
    expect(bookedArrivalSearch('  Hoàng Quốc Việt ')).toBe('Hoàng Quốc Việt');
    expect(bookedArrivalSearch('BK')).toBe('BK');
  });

  it('are asked of exactly the statuses that can be received', () => {
    expect(BOOKED_ARRIVAL_STATUSES).toEqual(['CONFIRMED', 'CHECKED_IN']);
  });

  it('keep only bookings with rooms not received and a status that can be received', () => {
    const found = bookedArrivals([
      [
        summary('ok', 'CONFIRMED', 1),
        summary('group', 'CHECKED_IN', 2),
        summary('all-in', 'CHECKED_IN', 0),
        summary('unknown-count', 'CONFIRMED', undefined),
        summary('hold', 'HOLD', 1),
        summary('cancelled', 'CANCELLED', 1),
        summary('no-show', 'NO_SHOW', 1),
        summary('out', 'CHECKED_OUT', 1),
      ],
    ]);
    expect(found.map((booking) => booking.id)).toEqual(['group', 'ok']);
  });

  it('merge the searches without repeating a booking, earliest arrival first', () => {
    const late = summary('late', 'CONFIRMED', 1, '2026-11-03T05:00:00Z');
    const early = summary('early', 'CHECKED_IN', 1, '2026-11-01T05:00:00Z');
    expect(bookedArrivals([[late], [early, late]]).map((booking) => booking.id)).toEqual(['early', 'late']);
  });

  it('stop at the limit', () => {
    const many = Array.from({ length: BOOKED_ARRIVAL_LIMIT + 5 }, (_, index) => summary(String(index), 'CONFIRMED', 1));
    expect(bookedArrivals([many])).toHaveLength(BOOKED_ARRIVAL_LIMIT);
  });
});

describe('the rooms received for a booking', () => {
  const room = (id: string, roomTypeId: string, status: 'PENDING' | 'IN_HOUSE') => ({ id, roomTypeId, status });
  const booking = (status: BookingStatus, rooms: ReturnType<typeof room>[]) =>
    ({ status, rooms }) as unknown as BookingDetail;

  it('start with the first room still awaiting its guests and list the types of them all', () => {
    expect(
      bookedArrivalRooms(
        booking('CHECKED_IN', [room('r1', 't1', 'IN_HOUSE'), room('r2', 't2', 'PENDING'), room('r3', 't2', 'PENDING')]),
      ),
    ).toEqual({ bookingRoomId: 'r2', count: 2, roomTypeIds: ['t2'] });
  });

  it('are none once nothing can be received', () => {
    expect(bookedArrivalRooms(booking('CHECKED_IN', [room('r1', 't1', 'IN_HOUSE')]))).toBeNull();
    expect(bookedArrivalRooms(booking('HOLD', [room('r1', 't1', 'PENDING')]))).toBeNull();
  });
});

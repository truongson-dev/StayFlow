import { describe, expect, it } from 'vitest';
import { bookedRoomToday } from './booked-room';
import type { TapeChartSegment } from './booking.schema';
const booking: TapeChartSegment = {
  bookingId: 'booking',
  bookingRoomId: 'room',
  code: 'BK001',
  guestName: null,
  roomTypeId: 'type',
  checkIn: '2026-10-30T07:00:00Z',
  checkOut: '2026-11-01T05:00:00Z',
  status: 'CONFIRMED',
  roomStatus: 'PENDING',
  businessStates: [],
};
describe('booked room on the hotel calendar', () => {
  it('includes arrival today before its check-in time and a late arrival', () => {
    for (const today of ['2026-10-30', '2026-10-31'])
      expect(bookedRoomToday([booking], today, 'Asia/Ho_Chi_Minh')).toEqual(booking);
  });
  it('excludes future arrivals and departure day', () => {
    for (const today of ['2026-10-29', '2026-11-01'])
      expect(bookedRoomToday([booking], today, 'Asia/Ho_Chi_Minh')).toBeUndefined();
  });
  it('excludes checked-in rooms and unconfirmed bookings', () => {
    expect(bookedRoomToday([{ ...booking, roomStatus: 'IN_HOUSE' }], '2026-10-30', 'Asia/Ho_Chi_Minh')).toBeUndefined();
    expect(bookedRoomToday([{ ...booking, status: 'HOLD' }], '2026-10-30', 'Asia/Ho_Chi_Minh')).toBeUndefined();
  });
  it('uses hotel dates at UTC midnight boundaries', () => {
    expect(
      bookedRoomToday([{ ...booking, checkIn: '2026-10-29T18:00:00Z' }], '2026-10-29', 'Asia/Ho_Chi_Minh'),
    ).toBeUndefined();
  });
});

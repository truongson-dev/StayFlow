import { describe, expect, it } from 'vitest';
import { bookingStatuses, type BookingRoomStatus } from './booking.schema';
import { isOverdueStay, tapeCheckOutDate, tapeOutOfOrder, tapeSegmentId, tapeStatus } from './tape-status';

describe('tape status', () => {
  it('keys each piece of a stay moved between rooms apart (B77)', () => {
    const left = { bookingRoomId: 'br-1', checkIn: '2026-09-25T05:00:00Z' };
    const moved = { bookingRoomId: 'br-1', checkIn: '2026-09-26T03:00:00Z' };
    expect(tapeSegmentId(left)).toBe('br-1@2026-09-25T05:00:00Z');
    expect(tapeSegmentId(left)).not.toBe(tapeSegmentId(moved));
  });

  it('colours a stay by its room row first', () => {
    for (const status of bookingStatuses) {
      expect(tapeStatus({ status, roomStatus: 'IN_HOUSE' })).toBe('CHECKED_IN');
      expect(tapeStatus({ status, roomStatus: 'CHECKED_OUT' })).toBe('CHECKED_OUT');
      expect(tapeStatus({ status, roomStatus: 'CANCELLED' })).toBeNull();
      expect(tapeStatus({ status, roomStatus: 'NO_SHOW' })).toBeNull();
    }
  });

  it('never paints a room that has not arrived as checked in', () => {
    const pending: BookingRoomStatus = 'PENDING';
    expect(tapeStatus({ status: 'HOLD', roomStatus: pending })).toBe('HOLD');
    expect(tapeStatus({ status: 'CONFIRMED', roomStatus: pending })).toBe('CONFIRMED');
    // B47: another room of the booking is in house; this one still waits for its guests.
    expect(tapeStatus({ status: 'CHECKED_IN', roomStatus: pending })).toBe('CONFIRMED');
    for (const status of ['CHECKED_OUT', 'CANCELLED', 'NO_SHOW'] as const)
      expect(tapeStatus({ status, roomStatus: pending })).toBeNull();
  });
});

describe('tape out of order (R5-20)', () => {
  it('reads periods as hotel days, open ones without an end and a same-day one as one day', () => {
    expect(
      tapeOutOfOrder(
        {
          outOfOrder: [
            { from: '2026-10-01T18:00:00Z', to: null },
            { from: '2026-10-03T02:00:00Z', to: '2026-10-05T03:00:00Z' },
            { from: '2026-10-06T02:00:00Z', to: '2026-10-06T05:00:00Z' },
          ],
        },
        'Asia/Ho_Chi_Minh',
      ),
    ).toEqual([
      { from: '2026-10-02' },
      { from: '2026-10-03', to: '2026-10-05' },
      { from: '2026-10-06', to: '2026-10-07' },
    ]);
  });
});

describe('overdue stays on the tape (R6-web-03)', () => {
  const zone = 'Asia/Ho_Chi_Minh';
  const now = new Date('2026-10-05T10:00:00Z'); // 17:00 hotel time
  it('keeps an in-house stay past its check-out on the board through today', () => {
    const dueOut = { roomStatus: 'IN_HOUSE' as const, checkOut: '2026-10-05T05:00:00Z' };
    expect(isOverdueStay(dueOut, now)).toBe(true);
    expect(tapeCheckOutDate(dueOut, zone, '2026-10-05', now)).toBe('2026-10-06');
    const daysAgo = { roomStatus: 'IN_HOUSE' as const, checkOut: '2026-10-02T05:00:00Z' };
    expect(tapeCheckOutDate(daysAgo, zone, '2026-10-05', now)).toBe('2026-10-06');
  });
  it('leaves stays that are not overdue at their planned check-out', () => {
    const later = { roomStatus: 'IN_HOUSE' as const, checkOut: '2026-10-07T05:00:00Z' };
    expect(isOverdueStay(later, now)).toBe(false);
    expect(tapeCheckOutDate(later, zone, '2026-10-05', now)).toBe('2026-10-07');
    const left = { roomStatus: 'CHECKED_OUT' as const, checkOut: '2026-10-05T05:00:00Z' };
    expect(isOverdueStay(left, now)).toBe(false);
    expect(tapeCheckOutDate(left, zone, '2026-10-05', now)).toBe('2026-10-05');
  });
});

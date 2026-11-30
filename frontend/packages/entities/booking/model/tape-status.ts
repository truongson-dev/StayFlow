import { addDays, zonedDate } from '@repo/shared/lib';
import type { BookingStatus, TapeChartRoom, TapeChartSegment } from './booking.schema';

/**
 * B77: a stay moved between rooms comes back as one segment per room with the same booking room id (the room left
 * ends at the move, checked out), so a board segment is keyed by its booking room and its own start.
 */
export function tapeSegmentId(segment: Pick<TapeChartSegment, 'bookingRoomId' | 'checkIn'>) {
  return `${segment.bookingRoomId}@${segment.checkIn}`;
}

/** States a tape chart draws; cancelled and no-show stays hold no room and are left out. */
export type TapeStatus = Extract<BookingStatus, 'HOLD' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT'>;

/**
 * Colour of one booking room on the tape chart. The room row's own state wins: in house is checked in, a row
 * that left is checked out, a cancelled or no-show row is not drawn. A row still waiting for its guests (PENDING)
 * takes its booking's state, except that a partly checked-in booking's waiting room has not arrived yet, so it is
 * drawn as confirmed rather than checked in (B47; Booking.kt: PENDING → IN_HOUSE → CHECKED_OUT).
 */
export function tapeStatus(segment: Pick<TapeChartSegment, 'status' | 'roomStatus'>): TapeStatus | null {
  switch (segment.roomStatus) {
    case 'IN_HOUSE':
      return 'CHECKED_IN';
    case 'CHECKED_OUT':
      return 'CHECKED_OUT';
    case 'CANCELLED':
    case 'NO_SHOW':
      return null;
    case 'PENDING':
      if (segment.status === 'HOLD') return 'HOLD';
      return segment.status === 'CONFIRMED' || segment.status === 'CHECKED_IN' ? 'CONFIRMED' : null;
  }
}

/**
 * R5-20: a room's out-of-order periods as hotel days for a tape chart: `from` is its first blocked day and `to` the
 * first day back in service, left out while no end is known; a period ending the day it starts still blocks that day.
 */
export function tapeOutOfOrder(room: Pick<TapeChartRoom, 'outOfOrder'>, timeZone: string) {
  return room.outOfOrder.map((period) => {
    const from = zonedDate(period.from, timeZone);
    if (!period.to) return { from };
    const to = zonedDate(period.to, timeZone);
    return { from, to: to > from ? to : addDays(from, 1) };
  });
}

/**
 * R6-web-03: an in-house stay past its planned check-out (OPERA "due out / overdue") still holds its room, so it stays
 * on the board until it is checked out.
 */
export function isOverdueStay(segment: Pick<TapeChartSegment, 'roomStatus' | 'checkOut'>, now: Date): boolean {
  return segment.roomStatus === 'IN_HOUSE' && Date.parse(segment.checkOut) <= now.getTime();
}

/**
 * The hotel day a tape bar ends on (its check-out day, which it does not cover): the planned check-out, or for an
 * overdue stay the day after [today] at the earliest, so the bar keeps covering today until the guest leaves.
 */
export function tapeCheckOutDate(
  segment: Pick<TapeChartSegment, 'roomStatus' | 'checkOut'>,
  timeZone: string,
  today: string,
  now: Date,
): string {
  const planned = zonedDate(segment.checkOut, timeZone);
  if (!isOverdueStay(segment, now)) return planned;
  const tomorrow = addDays(today, 1);
  return planned > tomorrow ? planned : tomorrow;
}

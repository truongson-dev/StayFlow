import {
  bookingActions,
  bookingStatuses,
  type BookingDetail,
  type BookingStatus,
  type BookingSummary,
} from '@repo/entities/booking';
import { arrivalRooms } from '../group-arrival';

/** The desk looks a booking up once it has typed this much, so one letter does not list the hotel. */
export const BOOKED_ARRIVAL_MIN_SEARCH = 2;
/** The most bookings the desk is offered for one search; it narrows the search for more. */
export const BOOKED_ARRIVAL_LIMIT = 10;

/** The statuses whose rooms can be received: the ones the booking allows check-in for (a HOLD is confirmed first). */
export const BOOKED_ARRIVAL_STATUSES: readonly BookingStatus[] = bookingStatuses.filter(
  (status) => bookingActions({ status }).checkIn,
);

/** The text a booking is searched by (code, guest name or phone), or null while it is too short. */
export function bookedArrivalSearch(text: string): string | null {
  const search = text.trim();
  return search.length >= BOOKED_ARRIVAL_MIN_SEARCH ? search : null;
}

/** A booking with a room still to receive and a status that lets the desk receive it. */
const receivable = (booking: Pick<BookingSummary, 'status' | 'pendingRoomCount'>) =>
  bookingActions(booking).checkIn && (booking.pendingRoomCount ?? 0) > 0;

/**
 * The bookings of one search per receivable status that still have rooms not received, earliest arrival first. A
 * booking none of whose rooms awaits the guests, or whose status cannot be received, is never offered.
 */
export function bookedArrivals(lists: readonly (readonly BookingSummary[])[]): BookingSummary[] {
  const found = new Map<string, BookingSummary>();
  for (const booking of lists.flat()) if (receivable(booking)) found.set(booking.id, booking);
  return [...found.values()]
    .sort((a, b) => Date.parse(a.checkIn) - Date.parse(b.checkIn) || a.code.localeCompare(b.code))
    .slice(0, BOOKED_ARRIVAL_LIMIT);
}

/** What the desk receives for a booking: its first room still awaiting the guests, and the types of all of them. */
export function bookedArrivalRooms(booking: BookingDetail) {
  const rooms = arrivalRooms(booking);
  const first = rooms[0];
  return first
    ? { bookingRoomId: first.id, count: rooms.length, roomTypeIds: [...new Set(rooms.map((room) => room.roomTypeId))] }
    : null;
}

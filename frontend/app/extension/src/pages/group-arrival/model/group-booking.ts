import type { BookingSummary } from '@repo/entities/booking';

/** A booking that still has guests to receive: not yet arrived, or a group already in with rooms to come (B100). */
function awaitsArrival(booking: Pick<BookingSummary, 'status' | 'pendingRoomCount'>) {
  if (booking.status === 'HOLD' || booking.status === 'CONFIRMED') return true;
  return booking.status === 'CHECKED_IN' && (booking.pendingRoomCount ?? 0) > 0;
}

/** The bookings of one lookup that still await arrival; a lookup with more pages is never a unique answer. */
export interface ArrivalCandidates {
  ids: string[];
  complete: boolean;
}

export function arrivalCandidates(page: {
  items: readonly Pick<BookingSummary, 'id' | 'status' | 'pendingRoomCount'>[];
  hasNext: boolean;
}): ArrivalCandidates {
  return { ids: page.items.filter(awaitsArrival).map((booking) => booking.id), complete: !page.hasNext };
}

/** The representative's phone found a booking, or found too many to choose: the name is not asked. */
export const phoneDecides = (byPhone: ArrivalCandidates | undefined) =>
  !!byPhone && (byPhone.ids.length > 0 || !byPhone.complete);

/**
 * The booking a declared group belongs to, looked up over the group's dates like the reservation lookup of an
 * OPERA/Mews online check-in: by the representative's phone first, and only when that finds nothing (an OTA booking
 * arrives without one, the guest may skip it) by the representative's name, unaccented in any word order. Linked only
 * when exactly one booking still awaits arrival; otherwise the desk picks one itself.
 */
export function groupBookingMatch(byPhone: ArrivalCandidates | undefined, byName: ArrivalCandidates | undefined) {
  const decided = phoneDecides(byPhone) ? byPhone : byName;
  return decided?.complete && decided.ids.length === 1 ? decided.ids[0]! : null;
}

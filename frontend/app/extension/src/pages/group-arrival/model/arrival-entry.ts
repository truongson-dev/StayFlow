/** The route of an arrival screen: the booking room it was started for, if any, and the room a walk-in prefers. */
export interface ArrivalRoute {
  id?: string;
  bookingRoomId?: string;
  roomId?: string;
}

export interface ArrivalBookingRoom {
  id: string;
  bookingRoomId: string;
}

/**
 * The booking room this arrival was started for: only while the booking the desk is working with is still that one
 * (clearing the code for another booking drops it) and the desk may check in. Without it the guests are a walk-in.
 */
export function arrivalBookingRoom(
  route: ArrivalRoute,
  arrivalBookingId: string | null,
  canCheckIn: boolean,
): ArrivalBookingRoom | null {
  return canCheckIn && route.id && route.bookingRoomId && arrivalBookingId === route.id
    ? { id: route.id, bookingRoomId: route.bookingRoomId }
    : null;
}

/**
 * Where "Nhập tay" leads. A booking room the arrival is for is received by hand at once: the booking is already known.
 * Without one the guest may still hold a booking, so where the desk can read and receive bookings it searches them
 * first (a guest typed anew would be a second booking and profile); elsewhere it types a walk-in.
 */
export function manualArrivalRoute(
  room: ArrivalBookingRoom | null,
  roomId: string | undefined,
  searchBookings: boolean,
) {
  if (room) return { name: 'manual-check-in', id: room.id, bookingRoomId: room.bookingRoomId } as const;
  return searchBookings ? ({ name: 'manual-search', roomId } as const) : ({ name: 'manual-walk-in', roomId } as const);
}

export type ArrivalBack = 'lookup' | 'group' | 'choice' | null;

/**
 * What the back arrow of the arrival screen undoes, innermost first: the booking lookup, then the opened group (to the
 * code entry), then the code entry (to the choice of how the guests are entered). The choice itself has none; the
 * screen stack's own back leaves it.
 */
export function arrivalBack({
  lookupOpen,
  group,
  method,
}: {
  lookupOpen: boolean;
  group: boolean;
  method: 'code' | null;
}): ArrivalBack {
  if (lookupOpen) return 'lookup';
  if (group) return 'group';
  return method === 'code' ? 'choice' : null;
}

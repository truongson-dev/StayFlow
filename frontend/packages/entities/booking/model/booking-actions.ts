import type { BookingRoomStatus, BookingStatus } from './booking.schema';

export type BookingTransitionAction = 'confirm' | 'cancel' | 'checkIn' | 'checkOut';

/** A column change requests an existing workflow, never an arbitrary status update. */
export function bookingTransitionAction(
  booking: { status: BookingStatus },
  target: BookingStatus,
): BookingTransitionAction | null {
  if (booking.status === target) return null;
  const actions = bookingActions(booking);
  if (target === 'CONFIRMED' && actions.confirm) return 'confirm';
  if (target === 'CANCELLED' && actions.cancel) return 'cancel';
  if (target === 'CHECKED_IN' && actions.checkIn) return 'checkIn';
  if (target === 'CHECKED_OUT' && actions.checkOut) return 'checkOut';
  // NO_SHOW is assigned by business-day close. Reversal/reinstatement are room/detail-specific actions.
  return null;
}

/**
 * Front-desk actions a booking's status allows; permissions are checked by the caller and the backend authorizes
 * every operation. A HOLD booking is confirmed before its rooms are checked in.
 */
export function bookingActions(booking: { status: BookingStatus }) {
  const { status } = booking;
  const open = status === 'HOLD' || status === 'CONFIRMED';
  return {
    confirm: status === 'HOLD',
    edit: open || status === 'CHECKED_IN',
    cancel: open,
    checkIn: status === 'CONFIRMED' || status === 'CHECKED_IN',
    checkOut: status === 'CHECKED_IN',
    /** A service order is served onto an in-house booking only. */
    addService: status === 'CHECKED_IN',
  };
}

/** A room is checked in while it still waits for its guests and its booking allows check-in. */
export function canCheckInBookingRoom(booking: { status: BookingStatus }, room: { status: BookingRoomStatus }) {
  return bookingActions(booking).checkIn && room.status === 'PENDING';
}

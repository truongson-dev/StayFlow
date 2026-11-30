import { describe, expect, it } from 'vitest';
import { bookingActions, bookingTransitionAction, canCheckInBookingRoom } from './booking-actions';
import { bookingStatuses, type BookingRoomStatus } from './booking.schema';

describe('booking actions', () => {
  it('maps board drops to workflows and rejects backward, terminal and no-show moves', () => {
    const transitions = bookingStatuses.flatMap((status) =>
      bookingStatuses.flatMap((target) => {
        const action = bookingTransitionAction({ status }, target);
        return action ? [`${status}:${target}:${action}`] : [];
      }),
    );
    expect(transitions).toEqual([
      'HOLD:CONFIRMED:confirm',
      'HOLD:CANCELLED:cancel',
      'CONFIRMED:CHECKED_IN:checkIn',
      'CONFIRMED:CANCELLED:cancel',
      'CHECKED_IN:CHECKED_OUT:checkOut',
    ]);
  });
  it('offers each front-desk action only in the statuses that allow it', () => {
    const allowed = (action: keyof ReturnType<typeof bookingActions>) =>
      bookingStatuses.filter((status) => bookingActions({ status })[action]);
    expect(allowed('confirm')).toEqual(['HOLD']);
    expect(allowed('edit')).toEqual(['HOLD', 'CONFIRMED', 'CHECKED_IN']);
    expect(allowed('cancel')).toEqual(['HOLD', 'CONFIRMED']);
    expect(allowed('checkIn')).toEqual(['CONFIRMED', 'CHECKED_IN']);
    expect(allowed('checkOut')).toEqual(['CHECKED_IN']);
    expect(allowed('addService')).toEqual(['CHECKED_IN']);
  });

  it('checks in only a pending room of a confirmed or partly checked-in booking', () => {
    const rooms: BookingRoomStatus[] = ['PENDING', 'IN_HOUSE', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'];
    expect(rooms.filter((status) => canCheckInBookingRoom({ status: 'CONFIRMED' }, { status }))).toEqual(['PENDING']);
    expect(rooms.filter((status) => canCheckInBookingRoom({ status: 'CHECKED_IN' }, { status }))).toEqual(['PENDING']);
    for (const status of ['HOLD', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'] as const)
      expect(canCheckInBookingRoom({ status }, { status: 'PENDING' })).toBe(false);
  });
});

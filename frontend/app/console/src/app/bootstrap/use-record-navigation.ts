import { useRef } from 'react';
import type { PmsHoldTarget } from '@repo/entities/pms';
import { financeHoldPath, holdPermission } from '../config/pms-hold-navigation';
import { reservationPath } from '../config/reservation-navigation';

type ReturnPoint = { session: string; hotel?: string; path: string };

/**
 * Opening a booking or reservation record from anywhere in the hotel, and closing it back to where it was opened when
 * that is still the same session and hotel.
 */
export function useRecordNavigation({
  sessionScope,
  hotelId,
  path,
  currentUrl,
  can,
  navigate,
}: {
  sessionScope: string;
  /** The hotel operations run in; it travels with every record link. */
  hotelId: string | undefined;
  /** The screen on show. */
  path: string;
  /** The screen on show with its query. */
  currentUrl: string;
  can: (permission: string) => boolean;
  navigate: (path: string) => void;
}) {
  const bookingReturn = useRef<ReturnPoint | undefined>(undefined);
  const reservationReturn = useRef<ReturnPoint | undefined>(undefined);
  const openReservation = (id: string, tab?: 'account' | 'services') => {
    if (!can('reservation.reservation.read')) return;
    if (!path.startsWith('/hotel/reservations'))
      reservationReturn.current = { session: sessionScope, hotel: hotelId, path: currentUrl };
    const query = new URLSearchParams();
    if (hotelId) query.set('accommodationId', hotelId);
    if (tab === 'account' || tab === 'services') query.set('tab', tab);
    navigate(`${reservationPath(id)}${query.size ? `?${query}` : ''}`);
  };
  const openBooking = (id: string) => {
    if (!can('booking.booking.read')) return;
    bookingReturn.current = { session: sessionScope, hotel: hotelId, path: currentUrl };
    // The hotel travels with the link, as for a reservation: an Owner of several hotels lands in the right one.
    const query = new URLSearchParams();
    if (hotelId) query.set('accommodationId', hotelId);
    navigate(`/hotel/bookings/${encodeURIComponent(id)}${query.size ? `?${query}` : ''}`);
  };
  // A blocking item of the PMS switch (owner settings) opens on its own screen inside the hotel the switch is for.
  const openHold = (target: PmsHoldTarget) => {
    if (target.kind === 'booking') openBooking(target.id);
    else if (target.kind === 'reservation') openReservation(target.id);
    else if (hotelId) navigate(financeHoldPath(target, hotelId));
  };
  const canOpenHold = (target: PmsHoldTarget) => can(holdPermission(target));
  return {
    openReservation,
    openBooking,
    openHold,
    canOpenHold,
    closeReservation: () => {
      const previous = reservationReturn.current;
      reservationReturn.current = undefined;
      navigate(
        previous?.session === sessionScope && previous.hotel === hotelId ? previous.path : '/hotel/reservations',
      );
    },
    closeBooking: () => {
      const previous = bookingReturn.current;
      bookingReturn.current = undefined;
      navigate(previous?.session === sessionScope && previous.hotel === hotelId ? previous.path : '/hotel/bookings');
    },
    /** A business-day shortcut into the bookings list closes back to [returnPath]. */
    rememberBookingReturn: (returnPath: string) => {
      bookingReturn.current = { session: sessionScope, hotel: hotelId, path: returnPath };
    },
  };
}

export type RecordNavigation = ReturnType<typeof useRecordNavigation>;

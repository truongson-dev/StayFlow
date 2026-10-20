import type { HttpClient } from '@repo/shared/api';
import {
  bookingDetailSchema,
  bookingPageSchema,
  checkoutStateSchema,
  earlyCheckInSchema,
  roomAvailabilityListSchema,
  tapeChartSchema,
  unassignedRoomListSchema,
  MAX_BOOKING_PAGE_SIZE,
  type BookingSource,
  type BookingStatus,
} from '../model/booking.schema';

/**
 * `GET /bookings`: [from]/[to] are business dates the stay overlaps; [q] is a code or booker name fragment;
 * [includeOverdue] also keeps in-house stays past their check-out, which the backend lists first, longest overdue first.
 */
export interface BookingListInput {
  status?: BookingStatus;
  source?: BookingSource;
  from?: string;
  to?: string;
  guestId?: string;
  q?: string;
  page?: number;
  size?: number;
  includeOverdue?: boolean;
  /** Open checkout workflows and room requests; includes staff-initiated workflows. */
  checkoutPending?: boolean;
  /** Bookings holding at least one room of this type. */
  roomTypeId?: string;
}
/** `GET /availability`: instants with offset. */
export interface AvailabilityInput {
  checkIn: string;
  checkOut: string;
  roomTypeId?: string;
}

export const bookingPath = (accommodationId: string, path = '') =>
  `/api/booking/accommodations/${encodeURIComponent(accommodationId)}${path}`;

/** The query the backend receives: a blank search or room type is dropped and the page size stays within the cap. */
export const bookingListQuery = (input: BookingListInput): BookingListInput => ({
  ...input,
  q: input.q?.trim() || undefined,
  roomTypeId: input.roomTypeId || undefined,
  size: input.size === undefined ? undefined : Math.min(input.size, MAX_BOOKING_PAGE_SIZE),
});

export function createBookingApi(client: HttpClient) {
  return {
    list: (accommodationId: string, input: BookingListInput, signal?: AbortSignal) =>
      client.request(bookingPath(accommodationId, '/bookings'), bookingPageSchema, {
        signal,
        query: { ...bookingListQuery(input) },
      }),
    detail: (accommodationId: string, bookingId: string, signal?: AbortSignal) =>
      client.request(bookingPath(accommodationId, `/bookings/${encodeURIComponent(bookingId)}`), bookingDetailSchema, {
        signal,
      }),
    availability: (accommodationId: string, input: AvailabilityInput, signal?: AbortSignal) =>
      client.request(bookingPath(accommodationId, '/availability'), roomAvailabilityListSchema, {
        signal,
        cache: 'no-store',
        query: { ...input },
      }),
    tapeChart: (accommodationId: string, from?: string, to?: string, signal?: AbortSignal) =>
      client.request(bookingPath(accommodationId, '/tape-chart'), tapeChartSchema, {
        signal,
        cache: 'no-store',
        query: { from, to },
      }),
    unassignedRooms: (accommodationId: string, signal?: AbortSignal) =>
      client.request(bookingPath(accommodationId, '/unassigned-rooms'), unassignedRoomListSchema, {
        signal,
        cache: 'no-store',
      }),
    earlyCheckIn: (accommodationId: string, bookingId: string, bookingRoomId: string, signal?: AbortSignal) =>
      client.request(
        bookingPath(
          accommodationId,
          `/bookings/${encodeURIComponent(bookingId)}/rooms/${encodeURIComponent(bookingRoomId)}/early-check-in`,
        ),
        earlyCheckInSchema,
        { signal, cache: 'no-store' },
      ),
    checkout: (accommodationId: string, bookingId: string, signal?: AbortSignal) =>
      client.request(
        bookingPath(accommodationId, `/bookings/${encodeURIComponent(bookingId)}/checkout`),
        checkoutStateSchema,
        { signal, cache: 'no-store' },
      ),
  };
}

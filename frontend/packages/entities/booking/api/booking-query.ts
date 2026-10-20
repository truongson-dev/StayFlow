import { throwIfAborted } from '@repo/shared/lib';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { bookingListQuery, createBookingApi, type AvailabilityInput, type BookingListInput } from './booking-api';
import type { BookingSummary } from '../model/booking.schema';

export const bookingKeys = {
  all: (sessionScope: string, accommodationId: string) => ['booking', sessionScope, accommodationId] as const,
  lists: (sessionScope: string, accommodationId: string) => ['booking', sessionScope, accommodationId, 'list'] as const,
  list: (sessionScope: string, accommodationId: string, input: BookingListInput) =>
    ['booking', sessionScope, accommodationId, 'list', input] as const,
  detail: (sessionScope: string, accommodationId: string, bookingId: string) =>
    ['booking', sessionScope, accommodationId, 'detail', bookingId] as const,
  availability: (sessionScope: string, accommodationId: string) =>
    ['booking', sessionScope, accommodationId, 'availability'] as const,
  tapeCharts: (sessionScope: string, accommodationId: string) =>
    ['booking', sessionScope, accommodationId, 'tape-chart'] as const,
  unassignedRooms: (sessionScope: string, accommodationId: string) =>
    ['booking', sessionScope, accommodationId, 'unassigned-rooms'] as const,
  checkout: (sessionScope: string, accommodationId: string, bookingId: string) =>
    ['booking', sessionScope, accommodationId, 'checkout', bookingId] as const,
  earlyCheckIn: (sessionScope: string, accommodationId: string, bookingId: string, bookingRoomId: string) =>
    ['booking', sessionScope, accommodationId, 'early-check-in', bookingId, bookingRoomId] as const,
};

/** One server page of bookings, newest first as the backend orders them. */
export function bookingListQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: BookingListInput,
) {
  return queryOptions({
    queryKey: bookingKeys.list(sessionScope, accommodationId, bookingListQuery(input)),
    queryFn: async ({ signal }) => unwrapApiResult(await createBookingApi(client).list(accommodationId, input, signal)),
  });
}

/** A board needs every matching booking, not the first table page. Abort on filter/tenant changes. */
export function bookingCollectionQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: Omit<BookingListInput, 'page' | 'size'>,
) {
  return queryOptions({
    queryKey: [...bookingKeys.lists(sessionScope, accommodationId), 'collection', bookingListQuery(input)],
    queryFn: async ({ signal }) => {
      const bookings = new Map<string, BookingSummary>();
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createBookingApi(client).list(accommodationId, { ...input, page, size: 100 }, signal),
        );
        result.items.forEach((booking) => bookings.set(booking.id, booking));
        if (!result.hasNext) return [...bookings.values()];
      }
    },
    refetchInterval: 30_000,
  });
}

export function bookingQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string, id: string) {
  return queryOptions({
    queryKey: bookingKeys.detail(sessionScope, accommodationId, id),
    queryFn: async ({ signal }) => unwrapApiResult(await createBookingApi(client).detail(accommodationId, id, signal)),
  });
}

export function availabilityQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: AvailabilityInput,
) {
  return queryOptions({
    queryKey: [...bookingKeys.availability(sessionScope, accommodationId), input] as const,
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createBookingApi(client).availability(accommodationId, input, signal)).items,
    staleTime: 0,
  });
}

/** Rooms × business dates [from]..[to]; omitted dates use the backend's current hotel day. */
export function tapeChartQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  from?: string,
  to?: string,
) {
  return queryOptions({
    queryKey: [...bookingKeys.tapeCharts(sessionScope, accommodationId), from, to] as const,
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createBookingApi(client).tapeChart(accommodationId, from, to, signal)),
    refetchInterval: 30000,
  });
}

/**
 * Every room stay still without a room, independent of the week and filters a board shows; refreshed like the tape chart
 * it explains.
 */
export function unassignedRoomsQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  return queryOptions({
    queryKey: bookingKeys.unassignedRooms(sessionScope, accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createBookingApi(client).unassignedRooms(accommodationId, signal)),
    refetchInterval: 30000,
  });
}

/** The early check-in surcharge if the room checked in now (B34); fresh on every read since it grows by the minute. */
export function earlyCheckInQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  bookingId: string,
  bookingRoomId: string,
) {
  return queryOptions({
    queryKey: bookingKeys.earlyCheckIn(sessionScope, accommodationId, bookingId, bookingRoomId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createBookingApi(client).earlyCheckIn(accommodationId, bookingId, bookingRoomId, signal)),
    staleTime: 0,
  });
}

export function checkoutQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string, id: string) {
  return queryOptions({
    queryKey: bookingKeys.checkout(sessionScope, accommodationId, id),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createBookingApi(client).checkout(accommodationId, id, signal)),
    staleTime: 0,
  });
}

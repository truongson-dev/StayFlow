import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createFolioApi } from './folio-api';

export const folioKeys = {
  reservation: (sessionScope: string, accommodationId: string, reservationId: string) =>
    ['folio', sessionScope, accommodationId, 'reservation', reservationId] as const,
  booking: (sessionScope: string, accommodationId: string, bookingId: string) =>
    ['folio', sessionScope, accommodationId, 'booking', bookingId] as const,
  all: (sessionScope: string, accommodationId: string) => ['folio', sessionScope, accommodationId] as const,
  detail: (sessionScope: string, accommodationId: string, bookingId: string) =>
    ['folio', sessionScope, accommodationId, bookingId] as const,
  receivableParties: (sessionScope: string, accommodationId: string, q: string) =>
    ['folio', sessionScope, accommodationId, 'receivable-parties', q.trim()] as const,
};

export function folioQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  bookingId: string,
) {
  return queryOptions({
    queryKey: folioKeys.detail(sessionScope, accommodationId, bookingId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createFolioApi(client).folio(accommodationId, bookingId, signal)),
  });
}

export function reservationFolioQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  reservationId: string,
) {
  return queryOptions({
    queryKey: folioKeys.reservation(sessionScope, accommodationId, reservationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createFolioApi(client).reservationFolios(accommodationId, reservationId, signal)),
  });
}

export function bookingFoliosQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  bookingId: string,
) {
  return queryOptions({
    queryKey: folioKeys.booking(sessionScope, accommodationId, bookingId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createFolioApi(client).bookingFolios(accommodationId, bookingId, signal)),
  });
}

/** Who a balance can go to: known debtors matching [q], under the folio prefix so a transfer refreshes them. */
export function receivablePartiesQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  q: string,
) {
  return queryOptions({
    queryKey: folioKeys.receivableParties(sessionScope, accommodationId, q),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createFolioApi(client).receivableParties(accommodationId, q.trim(), signal)),
  });
}

/** All the money around a stay: its booking's folios, or its own when it has no booking. */
export function stayFoliosQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  { id, bookingId }: { id: string; bookingId: string | null },
) {
  const api = createFolioApi(client);
  return queryOptions({
    queryKey:
      bookingId === null
        ? folioKeys.reservation(sessionScope, accommodationId, id)
        : folioKeys.booking(sessionScope, accommodationId, bookingId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await (bookingId === null
          ? api.reservationFolios(accommodationId, id, signal)
          : api.bookingFolios(accommodationId, bookingId, signal)),
      ),
  });
}

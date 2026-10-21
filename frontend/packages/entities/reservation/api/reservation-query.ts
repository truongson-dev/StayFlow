import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createReservationApi } from './reservation-api';

export const reservationKeys = {
  scope: (sessionScope: string, accommodationId: string) => ['reservation', sessionScope, accommodationId] as const,
  context: (sessionScope: string, accommodationId: string) =>
    ['reservation', sessionScope, accommodationId, 'context'] as const,
  managedLists: (sessionScope: string, accommodationId: string) =>
    ['reservation', sessionScope, accommodationId, 'managed-list'] as const,
  management: (sessionScope: string, accommodationId: string, reservationId: string) =>
    ['reservation', sessionScope, accommodationId, 'management', reservationId] as const,
  checkout: (sessionScope: string, accommodationId: string, reservationId: string) =>
    ['reservation', sessionScope, accommodationId, 'checkout', reservationId] as const,
  checkoutChat: (sessionScope: string, accommodationId: string, reservationId: string) =>
    ['reservation', sessionScope, accommodationId, 'checkout-chat', reservationId] as const,
  byCode: (sessionScope: string, accommodationId: string, code: string) =>
    ['reservation', sessionScope, accommodationId, 'by-code', code.trim().toUpperCase()] as const,
  all: ['reservation'] as const,
  roomStays: (sessionScope: string, accommodationId: string) =>
    ['reservation', sessionScope, accommodationId, 'room-stays'] as const,
  detail: (sessionScope: string, accommodationId: string, reservationId: string) =>
    ['reservation', sessionScope, accommodationId, 'detail', reservationId] as const,
};

export function reservationQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  reservationId: string,
) {
  return queryOptions({
    queryKey: reservationKeys.detail(sessionScope, accommodationId, reservationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createReservationApi(client).getReservation(accommodationId, reservationId, signal)),
  });
}

export function reservationByCodeQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  code: string,
) {
  return queryOptions({
    queryKey: reservationKeys.byCode(sessionScope, accommodationId, code),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createReservationApi(client).getReservationByCode(accommodationId, code, signal)),
  });
}

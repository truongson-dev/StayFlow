import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import type { ManagedReservation } from '../model/managed-reservation.schema';
import {
  createManagedReservationApi,
  managedReservationsInput,
  type ManagedReservationCollectionInput,
} from './managed-reservation-api';
import { reservationKeys } from './reservation-query';

/** Reception mode and hotel clock do not require Property-read or Reservation-read permission. */
export function reservationOperationalContextQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
) {
  return queryOptions({
    queryKey: reservationKeys.context(sessionScope, accommodationId),
    staleTime: 0,
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createManagedReservationApi(client).context(accommodationId, signal)),
  });
}

/** A room rack/dispatch needs complete admitted rows. Pages stay private until the complete, abortable snapshot succeeds. */
export function managedReservationCollectionQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: ManagedReservationCollectionInput = {},
) {
  const normalized = managedReservationsInput({ ...input, offset: 0, limit: 500 });
  return queryOptions({
    queryKey: [...reservationKeys.managedLists(sessionScope, accommodationId), 'collection', normalized],
    queryFn: async ({ signal }) => (await readManagedSnapshot(client, accommodationId, normalized, signal)).items,
    refetchInterval: 30_000,
  });
}
export function managedReservationQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  reservationId: string,
) {
  return queryOptions({
    queryKey: reservationKeys.management(sessionScope, accommodationId, reservationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createManagedReservationApi(client).detail(accommodationId, reservationId, signal)),
  });
}
export function reservationCheckoutQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  reservationId: string,
) {
  return queryOptions({
    queryKey: reservationKeys.checkout(sessionScope, accommodationId, reservationId),
    staleTime: 0,
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createManagedReservationApi(client).checkout(accommodationId, reservationId, signal)),
  });
}
export function reservationCheckoutChatQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  reservationId: string,
) {
  return queryOptions({
    queryKey: reservationKeys.checkoutChat(sessionScope, accommodationId, reservationId),
    staleTime: 0,
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createManagedReservationApi(client).checkoutChat(accommodationId, reservationId, signal)),
  });
}

async function readManagedSnapshot(
  client: HttpClient,
  accommodationId: string,
  normalized: ReturnType<typeof managedReservationsInput>,
  signal: AbortSignal,
) {
  const rows = new Map<string, ManagedReservation>();
  const api = createManagedReservationApi(client);
  let timeZone: string | null = null;
  let nativePms: boolean | null = null;
  for (let offset = 0; ; offset += normalized.limit) {
    throwIfAborted(signal);
    const page = unwrapApiResult(await api.list(accommodationId, { ...normalized, offset }, signal));
    throwIfAborted(signal);
    if (timeZone !== null && page.timeZone !== undefined && timeZone !== page.timeZone)
      throw new Error('Accommodation time zone changed while loading');
    timeZone = page.timeZone ?? timeZone;
    if (nativePms !== null && page.nativePms !== undefined && nativePms !== page.nativePms)
      throw new Error('Accommodation PMS mode changed while loading');
    nativePms = page.nativePms ?? nativePms;
    page.items.forEach((row) => rows.set(row.id, row));
    if (!page.hasNext) return { items: [...rows.values()], timeZone, nativePms };
    if (page.items.length === 0) throw new Error('Incomplete reservation page');
  }
}
/** Keeps hotel time zone available even for an empty room rack, without requiring accommodation read. */
export function managedReservationSnapshotQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: ManagedReservationCollectionInput = {},
) {
  const normalized = managedReservationsInput({ ...input, offset: 0, limit: 500 });
  return queryOptions({
    queryKey: [...reservationKeys.managedLists(sessionScope, accommodationId), 'snapshot', normalized],
    queryFn: ({ signal }) => readManagedSnapshot(client, accommodationId, normalized, signal),
    refetchInterval: 30_000,
  });
}

/** Read-only checkout decision snapshot; polling never posts prices, fees or key return. */
export function reservationCheckoutPreviewQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  reservationId: string,
) {
  return queryOptions({
    queryKey: [...reservationKeys.checkout(sessionScope, accommodationId, reservationId), 'preview'],
    staleTime: 0,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await createManagedReservationApi(client).checkoutPreview(accommodationId, reservationId, signal),
      ),
  });
}

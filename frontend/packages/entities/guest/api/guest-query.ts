import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createGuestApi, type GuestListInput } from './guest-api';

export const guestKeys = {
  all: (sessionScope: string, accommodationId: string) => ['guest', sessionScope, accommodationId] as const,
  list: (sessionScope: string, accommodationId: string, input: GuestListInput) =>
    ['guest', sessionScope, accommodationId, 'list', input] as const,
  detail: (sessionScope: string, accommodationId: string, guestId: string) =>
    ['guest', sessionScope, accommodationId, 'detail', guestId] as const,
  checkinGroup: (sessionScope: string, accommodationId: string, code: string) =>
    ['guest', sessionScope, accommodationId, 'checkin-group', code.trim().toUpperCase()] as const,
  identity: (sessionScope: string, accommodationId: string, identityId: string) =>
    ['guest', sessionScope, accommodationId, 'identity', identityId] as const,
  checkinLink: (sessionScope: string, accommodationId: string) =>
    ['guest', sessionScope, accommodationId, 'checkin-link'] as const,
};

/** One server page of the guest directory, 20 rows by default; the previous page stays while the next loads. */
export function guestListQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: GuestListInput,
) {
  const normalized: GuestListInput = {
    q: input.q?.trim() || undefined,
    source: input.source,
    page: input.page,
    size: input.size ?? 20,
  };
  return queryOptions({
    queryKey: guestKeys.list(sessionScope, accommodationId, normalized),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createGuestApi(client).list(accommodationId, normalized, signal)),
    placeholderData: keepPreviousData,
  });
}

export function guestQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string, guestId: string) {
  return queryOptions({
    queryKey: guestKeys.detail(sessionScope, accommodationId, guestId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createGuestApi(client).detail(accommodationId, guestId, signal)),
  });
}

/** Personal data: keep it only while the check-in screen uses it. */
export function checkinGroupQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  code: string,
) {
  return queryOptions({
    queryKey: guestKeys.checkinGroup(sessionScope, accommodationId, code),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createGuestApi(client).checkinGroup(accommodationId, code, signal)),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
}

/** The accommodation's pre-check-in link for reception to share; it only changes with the deployment. */
export function checkinLinkQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  return queryOptions({
    queryKey: guestKeys.checkinLink(sessionScope, accommodationId),
    queryFn: async ({ signal }) => unwrapApiResult(await createGuestApi(client).checkinLink(accommodationId, signal)),
    staleTime: Infinity,
  });
}

/** An explicit document open: no background reads (each HTTP read is audited), no durable or warm cache. */
export function guestIdentityQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  identityId: string,
) {
  return queryOptions({
    queryKey: guestKeys.identity(sessionScope, accommodationId, identityId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createGuestApi(client).identity(accommodationId, identityId, signal)),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    meta: { persist: false },
  });
}

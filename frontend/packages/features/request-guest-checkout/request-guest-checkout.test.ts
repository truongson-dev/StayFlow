import { describe, expect, it } from 'vitest';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { guestCheckoutKeys, guestCheckoutStatusQueryOptions } from '@repo/entities/booking';
import { guestCheckoutFailure, requestGuestCheckoutMutationOptions } from './index';

const requestWith = async (response: () => Response) => {
  const calls: { url: string; method?: string; authorization: string | null }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://example.test',
    getHeaders: () => ({ authorization: 'Bearer guest-access' }),
    fetcher: async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method,
        authorization: new Headers(init?.headers).get('authorization'),
      });
      return response();
    },
  });
  const queryClient = new QueryClient();
  queryClient.setQueryData(guestCheckoutKeys.status('stay-1'), null);
  await new MutationObserver(
    queryClient,
    requestGuestCheckoutMutationOptions({ client, queryClient, sessionScope: 'stay-1' }),
  ).mutate();
  // The started checkout is read back so the card survives a reload.
  expect(queryClient.getQueryState(guestCheckoutKeys.status('stay-1'))?.isInvalidated).toBe(true);
  return calls;
};

const httpError = (status: number, code?: string, params?: Record<string, string | number>) =>
  new ApiRequestError({
    kind: 'http',
    status,
    message: 'refused',
    ...(code ? { code } : {}),
    ...(params ? { params } : {}),
  });

describe('request guest checkout', () => {
  it('posts with the guest access token and accepts a JSON object or an empty 204', async () => {
    expect(await requestWith(() => Response.json({ status: 'CHECKOUT_PENDING' }))).toEqual([
      {
        url: 'https://example.test/api/booking/guest/checkout-request',
        method: 'POST',
        authorization: 'Bearer guest-access',
      },
    ]);
    await expect(requestWith(() => new Response(null, { status: 204 }))).resolves.toHaveLength(1);
  });

  it('keeps the authoritative POST receipt when the subsequent status read fails', async () => {
    const receipt = { initiatedAt: '2026-10-14T01:00:00Z', triggerSource: 'GUEST' };
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (_input, init) =>
        init?.method === 'POST' ? Response.json(receipt) : new Response(null, { status: 503 }),
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const dependencies = { client, queryClient, sessionScope: 'receipt' };
    await new MutationObserver(queryClient, requestGuestCheckoutMutationOptions(dependencies)).mutate();
    await expect(queryClient.fetchQuery(guestCheckoutStatusQueryOptions(dependencies))).rejects.toBeDefined();
    expect(queryClient.getQueryData(guestCheckoutKeys.status('receipt'))).toEqual(receipt);
    queryClient.clear();
  });

  it('reads the server cancellation after a successful request and permits another request', async () => {
    let started = false;
    let posts = 0;
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (_input, init) => {
        if (init?.method === 'POST') {
          started = true;
          posts += 1;
          return new Response(null, { status: 204 });
        }
        return started
          ? Response.json({ initiatedAt: '2026-10-10T01:00:00Z', triggerSource: 'GUEST' })
          : new Response(null, { status: 204 });
      },
    });
    const queryClient = new QueryClient();
    const dependencies = { client, queryClient, sessionScope: 'stay-cancelled' };
    const mutation = new MutationObserver(queryClient, requestGuestCheckoutMutationOptions(dependencies));
    const status = guestCheckoutStatusQueryOptions(dependencies);
    await mutation.mutate();
    expect(await queryClient.fetchQuery(status)).not.toBeNull();
    started = false; // Reception cancels the request while the guest page remains mounted.
    expect(await queryClient.fetchQuery(status)).toBeNull();
    await mutation.mutate();
    expect(await queryClient.fetchQuery(status)).not.toBeNull();
    expect(posts).toBe(2);
    queryClient.clear();
  });

  it('classifies refusals into hide, closed and retry', async () => {
    await expect(requestWith(() => Response.json({ code: 'BOOKING_NOT_FOUND' }, { status: 404 }))).rejects.toSatisfy(
      (error) => guestCheckoutFailure(error) === 'unavailable',
    );
    expect(guestCheckoutFailure(httpError(404))).toBe('unavailable');
    expect(guestCheckoutFailure(httpError(409, 'BOOKING_PMS_MODE_EXTERNAL'))).toBe('unavailable');
    expect(guestCheckoutFailure(httpError(409, 'BOOKING_INVALID_STATE'))).toBe('retry');
    // A group room still to arrive: the guest asks again once reception checks it in or removes it.
    expect(
      guestCheckoutFailure(httpError(409, 'BOOKING_INVALID_STATE', { reason: 'ROOM_PENDING', pendingRooms: 1 })),
    ).toBe('retry');
    expect(guestCheckoutFailure(httpError(503, 'BOOKING_UNAVAILABLE'))).toBe('retry');
    expect(guestCheckoutFailure(new Error('offline'))).toBe('retry');
  });

  it.each(['CHECKED_OUT', 'CANCELLED', 'NO_SHOW'])('closes checkout only for known terminal status %s', (status) => {
    expect(guestCheckoutFailure(httpError(409, 'BOOKING_INVALID_STATE', { status, reason: 'STAY_NOT_IN_HOUSE' }))).toBe(
      'closed',
    );
    expect(guestCheckoutFailure(httpError(409, 'BOOKING_INVALID_STATE', { status }))).toBe('closed');
  });

  it.each(['IN_HOUSE', 'PENDING', 'CONFIRMED', 'FUTURE_STATE'])(
    'keeps checkout available for nonterminal or unknown status %s',
    (status) => {
      expect(guestCheckoutFailure(httpError(409, 'BOOKING_INVALID_STATE', { status, reason: 'NEW_REASON' }))).toBe(
        'retry',
      );
    },
  );

  it('does not treat an unknown reason without a status as a closed stay', () => {
    expect(guestCheckoutFailure(httpError(409, 'BOOKING_INVALID_STATE', { reason: 'NEW_REASON' }))).toBe('retry');
  });
});

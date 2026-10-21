import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { adjustFolioMutationOptions } from './index';

const folio = {
  id: 'f-1',
  bookingId: 'b-1',
  status: 'OPEN',
  closedAt: null,
  subtotal: 900000,
  vat: 0,
  total: 900000,
  paid: 0,
  balance: 900000,
  charges: [],
  payments: [],
  transfers: [],
  createdAt: '2026-09-24T03:00:00Z',
  updatedAt: '2026-09-25T03:00:00Z',
};
function harness(body: unknown, status = 201) {
  const cache = new QueryClient();
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), init });
      return Response.json(body, { status });
    },
  });
  const deps = { client, queryClient: cache, sessionScope: 's', accommodationId: 'acc-1' };
  return { cache, requests, deps };
}

describe('adjust folio', () => {
  it('posts a signed correction and refetches every view of the folio', async () => {
    const { cache, requests, deps } = harness(folio);
    const booking = bookingKeys.detail('s', 'acc-1', 'b-1');
    const merged = folioKeys.detail('s', 'acc-1', 'b-1');
    cache.setQueryData(booking, {});
    cache.setQueryData(merged, { total: 2 });
    await new MutationObserver(cache, adjustFolioMutationOptions(deps)).mutate({
      idempotencyKey: 'adjust-intent',
      bookingId: 'b-1',
      amount: -100000,
      reason: 'Giảm giá khách quen',
    });
    expect(new Headers(requests[0]?.init?.headers).get('Idempotency-Key')).toBe('adjust-intent');
    expect(requests[0]?.url).toBe('https://api.test/api/billing/accommodations/acc-1/bookings/b-1/folio/adjustments');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ amount: -100000, reason: 'Giảm giá khách quen' });
    expect(cache.getQueryState(booking)?.isInvalidated).toBe(true);
    // One folio of a split booking must never replace the merged booking summary.
    expect(cache.getQueryData(merged)).toEqual({ total: 2 });
    expect(cache.getQueryState(merged)?.isInvalidated).toBe(true);
  });

  it('records the room a reservation folio adjustment belongs to', async () => {
    const { cache, requests, deps } = harness(folio);
    await new MutationObserver(cache, adjustFolioMutationOptions(deps)).mutate({
      idempotencyKey: 'adjust-room',
      folioId: 'f-1',
      reservationId: 'room-2',
      amount: 100,
      reason: 'Correction',
    });
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      amount: 100,
      reason: 'Correction',
      reservationId: 'room-2',
    });
  });

  it('rejects a zero adjustment', async () => {
    const { cache, requests, deps } = harness(folio);
    await expect(
      new MutationObserver(cache, adjustFolioMutationOptions(deps)).mutate({
        idempotencyKey: 'adjust-intent',
        bookingId: 'b-1',
        amount: 0,
        reason: 'x',
      }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
});

it('preserves the adjustment key across a lost response retry', async () => {
  const cache = new QueryClient();
  const keys: (string | null)[] = [];
  let first = true;
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (_, init) => {
      keys.push(new Headers(init?.headers).get('Idempotency-Key'));
      expect(JSON.parse(String(init?.body))).toEqual({ amount: 100, reason: 'Correction' });
      if (first) {
        first = false;
        throw new TypeError('Response lost');
      }
      return Response.json(folio);
    },
  });
  const observer = new MutationObserver(
    cache,
    adjustFolioMutationOptions({ client, queryClient: cache, sessionScope: 's', accommodationId: 'h' }),
  );
  const input = { bookingId: 'b-1', amount: 100, reason: 'Correction', idempotencyKey: 'same-intent' };
  await expect(observer.mutate(input)).rejects.toThrow();
  await observer.mutate(input);
  expect(keys).toEqual(['same-intent', 'same-intent']);
  cache.clear();
});

it('adjusts a bookingless Folio account and does not create a fake legacy cache key', async () => {
  const { cache, requests, deps } = harness({ ...folio, bookingId: null });
  await new MutationObserver(cache, adjustFolioMutationOptions(deps)).mutate({
    folioId: 'native-folio',
    idempotencyKey: 'native-adjustment',
    amount: -100,
    reason: 'Account credit',
  });
  expect(requests[0]?.url).toBe('https://api.test/api/billing/accommodations/acc-1/folios/native-folio/adjustments');
  expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ amount: -100, reason: 'Account credit' });
  expect(
    cache
      .getQueryCache()
      .getAll()
      .some((query) => query.queryKey.includes(null)),
  ).toBe(false);
});

it.each([{ bookingId: 'b', folioId: 'f' }])(
  'rejects an adjustment that does not say which account it changes: %j',
  async (target) => {
    const { cache, requests, deps } = harness({});
    await expect(
      new MutationObserver(cache, adjustFolioMutationOptions(deps)).mutate({
        ...target,
        idempotencyKey: 'invalid',
        amount: 100,
        reason: 'Correction',
      } as never),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  },
);

import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import { bookingKeys } from '@repo/entities/booking';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { folioKeys } from '@repo/entities/folio';
import { reservationKeys } from '@repo/entities/reservation';
import { recordPaymentMutationOptions } from './index';

const payment = {
  id: 'p-1',
  folioId: 'f-1',
  kind: 'PAYMENT',
  method: 'CASH',
  amount: 500000,
  reference: null,
  note: null,
  cashEntryId: 'ce-1',
  cashShiftId: 'cs-1',
  debtId: null,
  receivedBy: { type: 'STAFF', id: 's-1' },
  paidAt: '2026-09-25T08:00:00Z',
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

describe('record payment', () => {
  it('sends the Idempotency-Key header and refreshes folio, booking, checkout and cash shift', async () => {
    const { cache, requests, deps } = harness({ payment, balance: 500000, idempotent: false });
    const keys = [
      folioKeys.detail('s', 'acc-1', 'b-1'),
      bookingKeys.detail('s', 'acc-1', 'b-1'),
      bookingKeys.checkout('s', 'acc-1', 'b-1'),
      cashShiftKeys.current('s', 'acc-1'),
    ];
    for (const key of keys) cache.setQueryData(key, {});
    const record = await new MutationObserver(cache, recordPaymentMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      idempotencyKey: 'key-1',
      amount: 500000,
      method: 'CASH',
      note: ' Cọc ',
    });
    expect(record.balance).toBe(500000);
    expect(requests[0]?.url).toBe('https://api.test/api/billing/accommodations/acc-1/bookings/b-1/payments');
    expect(new Headers(requests[0]?.init?.headers).get('idempotency-key')).toBe('key-1');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ amount: 500000, method: 'CASH', note: 'Cọc' });
    for (const key of keys) expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it('keeps the shift requirement as a typed failure', async () => {
    const { cache, deps } = harness({ code: 'FINANCE_SHIFT_REQUIRED', message: 'open a shift' }, 409);
    const failure = await new MutationObserver(cache, recordPaymentMutationOptions(deps))
      .mutate({ bookingId: 'b-1', idempotencyKey: 'key-2', amount: 1, method: 'CASH' })
      .catch((error: unknown) => error);
    expect((failure as ApiRequestError).error).toMatchObject({ code: 'FINANCE_SHIFT_REQUIRED' });
  });
});

it('routes a native receipt to the selected stay and refreshes every member without touching another hotel or session', async () => {
  const { cache, requests, deps } = harness({ payment, balance: 0, idempotent: false });
  const affected = [
    folioKeys.reservation('s', 'acc-1', 'r-1'),
    folioKeys.reservation('s', 'acc-1', 'r-2'),
    reservationKeys.detail('s', 'acc-1', 'r-2'),
  ];
  const unrelated = [
    folioKeys.reservation('s', 'acc-2', 'r-1'),
    folioKeys.reservation('other-session', 'acc-1', 'r-1'),
  ];
  for (const key of [...affected, ...unrelated]) cache.setQueryData(key, { retained: true });
  const result = await new MutationObserver(cache, recordPaymentMutationOptions(deps)).mutate({
    folioId: 'f/a',
    reservationId: 'r?1',
    idempotencyKey: 'native-intent',
    amount: 1,
    method: 'CARD',
  });
  expect(result.payment.id).toBe('p-1');
  expect(requests[0]?.url).toBe(
    'https://api.test/api/billing/accommodations/acc-1/folios/f%2Fa/payments?reservationId=r%3F1',
  );
  expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ amount: 1, method: 'CARD' });
  expect(new Headers(requests[0]?.init?.headers).get('Idempotency-Key')).toBe('native-intent');
  for (const key of affected) expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
  for (const key of unrelated) expect(cache.getQueryState(key)?.isInvalidated).toBe(false);
});

it.each([
  {},
  { bookingId: 'b', folioId: 'f' },
  { bookingId: 'b', reservationId: 'r' },
  { reservationId: 'r' },
  { folioId: '' },
])('rejects ambiguous or incomplete financial selectors before HTTP: %j', async (target) => {
  const { cache, requests, deps } = harness({});
  await expect(
    new MutationObserver(cache, recordPaymentMutationOptions(deps)).mutate({
      ...target,
      idempotencyKey: 'invalid',
      amount: 1,
      method: 'CARD',
    } as never),
  ).rejects.toThrow();
  expect(requests).toHaveLength(0);
});

it('does not retry a lost native payment response automatically and preserves the key on an explicit retry', async () => {
  const cache = new QueryClient({ defaultOptions: { mutations: { retry: 3 } } });
  const keys: (string | null)[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (_url, init) => {
      keys.push(new Headers(init?.headers).get('Idempotency-Key'));
      if (keys.length === 1) throw new TypeError('Response lost');
      return Response.json({ payment, balance: 0, idempotent: true });
    },
  });
  const mutation = new MutationObserver(
    cache,
    recordPaymentMutationOptions({ client, queryClient: cache, sessionScope: 's', accommodationId: 'a' }),
  );
  const input = { folioId: 'f', idempotencyKey: 'retained-intent', amount: 1, method: 'CARD' as const };
  await expect(mutation.mutate(input)).rejects.toThrow();
  expect(keys).toEqual(['retained-intent']);
  expect((await mutation.mutate(input)).idempotent).toBe(true);
  expect(keys).toEqual(['retained-intent', 'retained-intent']);
});

it('rejects an in-flight receipt after the session changes without invalidating the replacement session', async () => {
  const cache = new QueryClient();
  let scope = 'old';
  const key = folioKeys.reservation('new', 'a', 'r');
  cache.setQueryData(key, { current: true });
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async () => {
      scope = 'new';
      return Response.json({ payment, balance: 0, idempotent: false });
    },
  });
  await expect(
    new MutationObserver(
      cache,
      recordPaymentMutationOptions({
        client,
        queryClient: cache,
        sessionScope: 'old',
        accommodationId: 'a',
        getScope: () => scope,
      }),
    ).mutate({
      folioId: 'f',
      idempotencyKey: 'old-intent',
      amount: 1,
      method: 'CARD',
    }),
  ).rejects.toThrow('Session changed');
  expect(cache.getQueryState(key)?.isInvalidated).toBe(false);
});

import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { serviceOrderKeys } from '@repo/entities/service-order';
import { inventoryKeys } from '@repo/entities/inventory';
import { cashBookKeys } from '@repo/entities/cash-book';
import { folioKeys } from '@repo/entities/folio';
import { updateServiceOrderMutationOptions, type ServiceOrderAction } from '.';

const order = {
  id: 'o1',
  code: 'DV-0001',
  type: 'FNB',
  bookingId: null,
  customerName: null,
  status: 'SERVED',
  total: 60000,
  guestTotal: 60000,
  paymentMethod: 'CASH',
  cashEntryId: 'c',
  note: null,
  items: [{ id: 'x', itemId: 'i', itemName: 'Cà phê', qty: 2, unitPrice: 30000, lineTotal: 60000 }],
  version: 3,
  createdBy: { type: 'STAFF', id: 's' },
  servedAt: '2026-09-25T01:00:00Z',
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T01:00:00Z',
};

it('serves a walk-in with payment and Idempotency-Key, edits and cancels; refreshes orders, stock and cash', async () => {
  const queryClient = new QueryClient();
  const keys = [serviceOrderKeys.list('s', 'h'), inventoryKeys.list('s', 'h', 'items'), cashBookKeys.summary('s', 'h')];
  for (const key of keys) queryClient.setQueryData(key, []);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(order));
  const options = updateServiceOrderMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const run = (action: ServiceOrderAction) =>
    queryClient.getMutationCache().build(queryClient, options).execute(action);
  await run({ kind: 'status', id: 'o1', status: 'SERVED', paymentMethod: 'CASH', idempotencyKey: 'k-9' });
  await run({ kind: 'status', id: 'o1', status: 'PREPARING' });
  await run({ kind: 'update', id: 'o1', input: { version: 3, note: '', items: [{ itemId: 'i', qty: 2 }] } });
  await run({
    kind: 'cancel',
    id: 'o1',
    reason: 'Khách đổi ý',
    stockDisposition: { reason: 'Đã kiểm đếm', items: [{ itemId: 'i', returnedQty: 1, consumedQty: 1, wastedQty: 0 }] },
  });
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(new Headers(calls[0]?.[1].headers).get('idempotency-key')).toBe('k-9');
  expect(new Headers(calls[1]?.[1].headers).has('idempotency-key')).toBe(false);
  expect(
    calls.map(([url, init]) => [
      url.replace('https://test.invalid/api/inventory/accommodations/h/service-orders', ''),
      init.method,
      JSON.parse(String(init.body)),
    ]),
  ).toEqual([
    ['/o1/status', 'POST', { status: 'SERVED', paymentMethod: 'CASH' }],
    ['/o1/status', 'POST', { status: 'PREPARING' }],
    ['/o1', 'PATCH', { version: 3, note: null, items: [{ itemId: 'i', qty: 2 }] }],
    [
      '/o1/cancel',
      'POST',
      {
        reason: 'Khách đổi ý',
        stockDisposition: {
          reason: 'Đã kiểm đếm',
          items: [{ itemId: 'i', returnedQty: 1, consumedQty: 1, wastedQty: 0 }],
        },
      },
    ],
  ]);
  for (const key of keys) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  await expect(run({ kind: 'cancel', id: 'o1', reason: ' ' })).rejects.toThrow();
  await expect(
    run({ kind: 'update', id: 'o1', input: { version: 3, items: [{ itemId: 'i', qty: 0 }] } }),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(4);
  queryClient.clear();
});

it('serves a native room order without taking a POS payment and refreshes shared Folio projections', async () => {
  const queryClient = new QueryClient();
  const key = folioKeys.reservation('s', 'h', 'native');
  queryClient.setQueryData(key, {});
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ ...order, bookingId: null, reservationId: 'native', paymentMethod: null, cashEntryId: null }),
  );
  const options = updateServiceOrderMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const served = await queryClient
    .getMutationCache()
    .build(queryClient, options)
    .execute({ kind: 'status', id: 'o1', status: 'SERVED' });
  expect(served.cashEntryId).toBeNull();
  const init = fetcher.mock.calls[0]?.[1] as RequestInit;
  expect(JSON.parse(String(init.body))).toEqual({ status: 'SERVED' });
  expect(new Headers(init.headers).has('Idempotency-Key')).toBe(false);
  expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  queryClient.clear();
});

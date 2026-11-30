import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { serviceOrderKeys } from '@repo/entities/service-order';
import { folioKeys } from '@repo/entities/folio';
import { bookingKeys } from '@repo/entities/booking';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { receiveGuestCashMutationOptions } from '.';

const order = {
  id: 'o1',
  code: 'SO26-0001',
  type: 'FNB',
  bookingId: 'b1',
  customerName: null,
  status: 'SERVED',
  total: 40000,
  guestTotal: 40000,
  paymentMethod: null,
  cashEntryId: null,
  note: null,
  items: [{ id: 'x', itemId: 'i', itemName: 'Nước', qty: 2, unitPrice: 20000, lineTotal: 40000 }],
  version: 3,
  createdBy: { type: 'GUEST', id: 'r1' },
  servedAt: '2026-09-25T01:00:00Z',
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T02:00:00Z',
  reservationId: 'r1',
  taskId: 't1',
  settlement: 'CASH',
  cash: {
    collectedBy: 'maid',
    amount: 43200,
    collectedAt: '2026-09-25T01:00:00Z',
    paymentId: 'p1',
    receivedAt: '2026-09-25T02:00:00Z',
  },
};

it('records the cash reception received and refreshes the pending list, folio, checkout and cash shift', async () => {
  const queryClient = new QueryClient();
  const keys = [
    serviceOrderKeys.pendingCash('s', 'h'),
    serviceOrderKeys.pendingCash('s', 'h', { bookingId: 'b1' }),
    serviceOrderKeys.pendingCash('s', 'h', { reservationId: 'r1' }),
    folioKeys.detail('s', 'h', 'b1'),
    bookingKeys.checkout('s', 'h', 'b1'),
    cashShiftKeys.all('s', 'h'),
  ];
  for (const key of keys) queryClient.setQueryData(key, []);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(order));
  const options = receiveGuestCashMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const received = await queryClient.getMutationCache().build(queryClient, options).execute('o1');
  expect(received.cash?.paymentId).toBe('p1');
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect([url, init.method]).toEqual([
    'https://test.invalid/api/inventory/accommodations/h/service-orders/o1/cash-received',
    'POST',
  ]);
  expect(keys.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual(keys.map(() => true));
  queryClient.clear();
});

it('refuses to act for a session that changed', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const queryClient = new QueryClient();
  const options = receiveGuestCashMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 'other',
    accommodationId: 'h',
  });
  await expect(queryClient.getMutationCache().build(queryClient, options).execute('o1')).rejects.toThrow(
    'Session changed',
  );
  expect(fetcher).not.toHaveBeenCalled();
});

it('receives native cash without a Booking and refreshes the shared Folio and stay projections', async () => {
  const queryClient = new QueryClient();
  const keys = [folioKeys.reservation('s', 'h', 'native'), folioKeys.reservation('s', 'h', 'sibling')];
  for (const key of keys) queryClient.setQueryData(key, {});
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ ...order, bookingId: null, reservationId: 'native' }),
  );
  const options = receiveGuestCashMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const result = await queryClient.getMutationCache().build(queryClient, options).execute('o1');
  expect(result.bookingId).toBeNull();
  expect(result.cash?.paymentId).toBe('p1');
  expect(keys.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([true, true]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).body).toBeUndefined();
  queryClient.clear();
});

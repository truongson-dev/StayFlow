import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  guestItemCollectionQueryOptions,
  guestItemLimit,
  guestOrderCollectionQueryOptions,
  guestOrderItemsText,
  guestOrderOfTask,
  guestOrderSettlementLabels,
  guestOrderTitle,
  isGuestItemAvailable,
  isGuestOrderOpen,
  type GuestItem,
} from '.';

const item = (change: Partial<GuestItem> = {}): GuestItem => ({
  id: 'cola',
  name: 'Coca',
  type: 'GOODS',
  group: 'MINIBAR',
  unit: 'lon',
  price: 22000,
  remaining: null,
  ...change,
});
const order = {
  id: 'o1',
  code: 'SO26-0001',
  type: 'FNB',
  status: 'NEW',
  settlement: 'CASH',
  taskId: 't1',
  total: 44000,
  note: null,
  items: [{ itemId: 'cola', itemName: 'Coca', qty: 2, unitPrice: 22000, lineTotal: 44000 }],
  servedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-10-03T01:00:00Z',
};
const dependencies = (fetcher: typeof fetch) => ({
  client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
  sessionScope: 'guest-1',
  accommodationId: 'h',
});

it('reads every catalog page of the guest minimart', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ items: [item()], page: 0, size: 100, hasNext: true }))
    .mockResolvedValueOnce(
      Response.json({
        items: [item({ id: 'spa', type: 'SERVICE', group: 'SPA' })],
        page: 1,
        size: 100,
        hasNext: false,
      }),
    );
  const queryClient = new QueryClient();
  const items = await queryClient.fetchQuery(guestItemCollectionQueryOptions(dependencies(fetcher)));
  expect(items.map((row) => row.id)).toEqual(['cola', 'spa']);
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
    'https://test.invalid/api/inventory/accommodations/h/guest/items?page=0&size=100',
    'https://test.invalid/api/inventory/accommodations/h/guest/items?page=1&size=100',
  ]);
  queryClient.clear();
});

it("reads the guest's own orders", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ items: [order], page: 0, size: 100, hasNext: false }));
  const queryClient = new QueryClient();
  expect(await queryClient.fetchQuery(guestOrderCollectionQueryOptions(dependencies(fetcher)))).toEqual([order]);
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    'https://test.invalid/api/inventory/accommodations/h/guest/orders?page=0&size=100',
  );
  queryClient.clear();
});

it('sells out goods only at a known 0 and leaves services unbounded', () => {
  expect([item(), item({ remaining: 2 }), item({ remaining: 0 })].map(isGuestItemAvailable)).toEqual([
    true,
    true,
    false,
  ]);
  expect(isGuestItemAvailable({ type: 'SERVICE', remaining: 0 })).toBe(true);
  expect([guestItemLimit(item({ remaining: 2 })), guestItemLimit(item())]).toEqual([2, Number.POSITIVE_INFINITY]);
  expect(guestItemLimit({ type: 'SERVICE', remaining: 1 })).toBe(Number.POSITIVE_INFINITY);
});

it('keeps an order open only while it is prepared', () => {
  expect((['NEW', 'PREPARING', 'SERVED', 'CANCELLED'] as const).map((status) => isGuestOrderOpen({ status }))).toEqual([
    true,
    true,
    false,
    false,
  ]);
});

it("describes the order behind a guest request from the order's own data", () => {
  const two = {
    ...order,
    items: [...order.items, { itemId: 'beer', itemName: 'Bia', qty: 1, unitPrice: 30000, lineTotal: 30000 }],
  };
  expect(guestOrderOfTask([order], 't1')).toBe(order);
  expect(guestOrderOfTask([order], 't2')).toBeUndefined();
  expect(guestOrderOfTask(undefined, 't1')).toBeUndefined();
  expect(guestOrderTitle(order)).toEqual({ key: 'Đơn {0}', values: ['SO26-0001'] });
  expect(guestOrderItemsText(two)).toBe('Coca × 2, Bia × 1');
  expect(guestOrderSettlementLabels.CASH.key).toBe('Trả tiền mặt khi nhận');
});

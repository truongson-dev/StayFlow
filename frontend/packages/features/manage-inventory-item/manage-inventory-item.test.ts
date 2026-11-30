import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { inventoryKeys } from '@repo/entities/inventory';
import { manageInventoryItemMutationOptions, type InventoryItemAction } from '.';

const item = {
  id: 'i1',
  code: 'HH-0001',
  name: 'Nước suối',
  type: 'GOODS',
  group: 'MINIBAR',
  unit: 'chai',
  price: 15000,
  hasVat: true,
  stock: 0,
  lowThreshold: 5,
  low: true,
  isActive: true,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
};

it('creates and updates catalog items, refreshing item lists only', async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(inventoryKeys.list('s', 'h', 'items', { low: true }), []);
  queryClient.setQueryData(inventoryKeys.list('s', 'h', 'documents'), []);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(item));
  const options = manageInventoryItemMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const run = (action: InventoryItemAction) =>
    queryClient.getMutationCache().build(queryClient, options).execute(action);
  await run({
    kind: 'create',
    input: { name: 'Nước suối', type: 'GOODS', group: 'MINIBAR', unit: 'chai', price: 15000, lowThreshold: 5 },
  });
  await run({ kind: 'update', id: 'i1', input: { price: 18000, isActive: false } });
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(calls.map(([url, init]) => [url, init.method, JSON.parse(String(init.body))])).toEqual([
    [
      'https://test.invalid/api/inventory/accommodations/h/items',
      'POST',
      { name: 'Nước suối', type: 'GOODS', group: 'MINIBAR', unit: 'chai', price: 15000, lowThreshold: 5 },
    ],
    ['https://test.invalid/api/inventory/accommodations/h/items/i1', 'PATCH', { price: 18000, isActive: false }],
  ]);
  expect(queryClient.getQueryState(inventoryKeys.list('s', 'h', 'items', { low: true }))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(inventoryKeys.list('s', 'h', 'documents'))?.isInvalidated).toBe(false);
  await expect(run({ kind: 'update', id: 'i1', input: { price: -1 } })).rejects.toThrow();
  await expect(
    run({ kind: 'create', input: { name: 'x', type: 'GOODS', group: 'MINIBAR', price: 1.5 } }),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(2);
  queryClient.clear();
});

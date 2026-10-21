import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { inventoryKeys } from '@repo/entities/inventory';
import { manageSupplierMutationOptions, type SupplierAction } from '.';

const supplier = {
  id: 's1',
  code: 'NCC-0001',
  name: 'Công ty A',
  phone: null,
  email: null,
  taxCode: null,
  address: null,
  note: null,
  isActive: true,
  payable: 0,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
};

it.each([
  [
    { kind: 'create', input: { name: ' Công ty A ', phone: '', taxCode: '0101' } },
    '',
    'POST',
    { name: 'Công ty A', taxCode: '0101' },
  ],
  [
    { kind: 'update', id: 's1', input: { phone: '', email: 'a@b.vn' } },
    '/s1',
    'PATCH',
    { phone: null, email: 'a@b.vn' },
  ],
  [{ kind: 'update', id: 's1', input: { isActive: false } }, '/s1', 'PATCH', { isActive: false }],
] as const)('sends %j and refreshes suppliers only', async (action, suffix, method, body) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(inventoryKeys.list('s', 'h', 'suppliers'), []);
  queryClient.setQueryData(inventoryKeys.list('s', 'h', 'items'), []);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(supplier));
  const options = manageSupplierMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  await queryClient
    .getMutationCache()
    .build(queryClient, options)
    .execute(action as SupplierAction);
  const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(url).toBe(`https://test.invalid/api/inventory/accommodations/h/suppliers${suffix}`);
  expect(init.method).toBe(method);
  expect(JSON.parse(String(init.body))).toEqual(body);
  expect(queryClient.getQueryState(inventoryKeys.list('s', 'h', 'suppliers'))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(inventoryKeys.list('s', 'h', 'items'))?.isInvalidated).toBe(false);
  await expect(
    queryClient
      .getMutationCache()
      .build(queryClient, options)
      .execute({ kind: 'create', input: { name: ' ' } }),
  ).rejects.toThrow();
  queryClient.clear();
});

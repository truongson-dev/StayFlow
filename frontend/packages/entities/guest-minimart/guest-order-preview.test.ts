import { QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { guestOrderPreviewQueryOptions } from './index';

it('reads a strict item-only preview and keeps the authoritative total instead of summing rounded lines', async () => {
  const requests: { url: string; method: string | undefined; body: unknown }[] = [];
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = {
    items: [
      { itemId: 'a', itemName: 'A', qty: 1, unitPrice: 114, lineTotal: 114 },
      { itemId: 'b', itemName: 'B', qty: 1, unitPrice: 114, lineTotal: 114 },
    ],
    total: 229,
  };
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) });
      return Response.json(result);
    },
  });
  const quote = await queryClient.fetchQuery(
    guestOrderPreviewQueryOptions(
      { client, accommodationId: 'hotel', sessionScope: 'guest', getScope: () => 'guest' },
      [
        { itemId: 'b', qty: 1 },
        { itemId: 'a', qty: 1 },
      ],
    ),
  );
  expect(quote.total).toBe(229);
  expect(quote.items.reduce((sum, row) => sum + row.lineTotal, 0)).toBe(228);
  expect(requests).toEqual([
    {
      url: 'https://test.invalid/api/inventory/accommodations/hotel/guest/orders/preview',
      method: 'POST',
      body: {
        items: [
          { itemId: 'a', qty: 1 },
          { itemId: 'b', qty: 1 },
        ],
      },
    },
  ]);
  queryClient.clear();
});

it('refuses a preview response after the owning session has changed', async () => {
  let scope = 'guest';
  const queryClient = new QueryClient();
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async () => {
      scope = 'other';
      return Response.json({ items: [], total: 0 });
    },
  });
  await expect(
    queryClient.fetchQuery(
      guestOrderPreviewQueryOptions(
        {
          client,
          accommodationId: 'hotel',
          sessionScope: 'guest',
          getScope: () => scope,
        },
        [{ itemId: 'a', qty: 1 }],
      ),
    ),
  ).rejects.toThrow('Session changed');
  queryClient.clear();
});

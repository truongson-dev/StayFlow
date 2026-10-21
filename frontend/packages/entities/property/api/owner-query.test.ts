import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { accommodationOwnerQueryOptions } from './property-query';

const owner = { name: 'Lâm phạm', email: 'owner@example.com', phone: null, active: true };

it('reads the hotel Owner from the hotel own owner route and keeps each hotel in its own cache entry', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(owner));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const cache = new QueryClient();
  await expect(cache.fetchQuery(accommodationOwnerQueryOptions(client, 'scope', 'hotel/1'))).resolves.toEqual(owner);
  expect(new URL(String(fetcher.mock.calls[0]?.[0])).pathname).toBe('/api/property/accommodations/hotel%2F1/owner');
  expect(accommodationOwnerQueryOptions(client, 'scope', 'hotel-1').queryKey).not.toEqual(
    accommodationOwnerQueryOptions(client, 'scope', 'hotel-2').queryKey,
  );
  cache.clear();
});

it('refuses an Owner reply without an email instead of showing a half row', async () => {
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: vi.fn<typeof fetch>(async () => Response.json({ name: 'Lâm phạm', phone: null })),
  });
  const cache = new QueryClient();
  await expect(cache.fetchQuery(accommodationOwnerQueryOptions(client, 'scope', 'hotel'))).rejects.toBeTruthy();
  cache.clear();
});

it('preserves an inactive Owner state from the endpoint', async () => {
  const inactive = { ...owner, active: false };
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher: async () => Response.json(inactive) });
  const cache = new QueryClient();
  await expect(cache.fetchQuery(accommodationOwnerQueryOptions(client, 'scope', 'hotel'))).resolves.toEqual(inactive);
  cache.clear();
});

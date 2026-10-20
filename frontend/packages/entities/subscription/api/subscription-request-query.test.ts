import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { subscriptionRequestQueryOptions } from './subscription-query';

it('reads a request by ID with a session-scoped cache and validates the response', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ id: 'malformed' }), { status: 200 }));
  const client = createHttpClient({ baseUrl: 'https://example.test', fetcher });
  const queries = new QueryClient();
  const options = subscriptionRequestQueryOptions(client, 'session-a', 'older request');
  expect(options.queryKey).toEqual(['subscription', 'session-a', 'request', 'older request']);
  expect(subscriptionRequestQueryOptions(client, 'session-a', '').enabled).toBe(false);
  await expect(queries.fetchQuery(options)).rejects.toBeDefined();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(String(fetcher.mock.calls[0]![0])).toBe('https://example.test/api/subscriptions/requests/older%20request');
  expect(fetcher.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  queries.clear();
});

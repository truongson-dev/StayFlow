import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { myWorkShiftQueryOptions } from './staff-query';

afterEach(() => vi.useRealTimers());

it('bounds a requested duty-read budget and aborts the pending transport', async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | null | undefined;
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (_url, init) => {
      signal = init?.signal;
      return new Promise<Response>(() => {});
    },
  });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = cache.fetchQuery(myWorkShiftQueryOptions(client, 'scope', 'hotel', () => 0, 5000));
  const failure = expect(result).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(5000);
  await failure;
  expect(signal?.aborted).toBe(true);
  cache.clear();
});

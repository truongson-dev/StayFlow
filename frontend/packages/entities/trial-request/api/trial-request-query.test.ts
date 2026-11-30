import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { trialRequestColumnQueryOptions, trialRequestPageQueryOptions } from './trial-request-query';
it('requests only one page and separates column filter caches', async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      items: [],
      page: 0,
      size: 20,
      hasNext: true,
      total: 45,
      statusCounts: { OPEN: 45, CLAIMED: 0, COMPLETED: 0, CANCELLED: 0 },
    }),
  );
  const client = createHttpClient({ baseUrl: 'https://fixture.test', fetcher });
  const queries = new QueryClient();
  try {
    const filters = { mine: true, status: 'OPEN' as const, search: 'hotel', from: '2026-10-01T00:00:00Z' };
    const result = await queries.fetchInfiniteQuery(trialRequestColumnQueryOptions(client, 'scope', filters));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.pages[0]?.total).toBe(45);
    const url = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(url.searchParams.get('size')).toBe('20');
    expect(url.searchParams.get('status')).toBe('OPEN');
    expect(url.searchParams.get('search')).toBe('hotel');
    expect(url.searchParams.get('mine')).toBe('true');
    expect(trialRequestColumnQueryOptions(client, 'scope', filters).queryKey).not.toEqual(
      trialRequestColumnQueryOptions(client, 'scope', { ...filters, mine: false }).queryKey,
    );
    expect(trialRequestColumnQueryOptions(client, 'scope', filters).queryKey).not.toEqual(
      trialRequestColumnQueryOptions(client, 'scope', { status: 'CLAIMED' }).queryKey,
    );
    await queries.fetchQuery(trialRequestPageQueryOptions(client, 'scope', {}, 2, 10));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(new URL(String(fetcher.mock.calls[1]?.[0])).searchParams.get('page')).toBe('2');
  } finally {
    queries.clear();
  }
});

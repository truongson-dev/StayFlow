import { expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { reportQueryOptions } from './index';
it('isolates a filtered historical inventory report from the normal cached report', async () => {
  const requests: URL[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) => {
      requests.push(new URL(String(url)));
      return Response.json({
        key: 'inventory',
        title: 'Kho',
        from: '2026-10-01',
        to: '2026-10-01',
        columns: [],
        rows: [],
        totals: {},
      });
    },
  });
  const cache = new QueryClient();
  const deps = { client, sessionScope: 's', accommodationId: 'hotel' };
  const normal = reportQueryOptions(deps, 'inventory', { from: '2026-10-01', to: '2026-10-01' });
  const filtered = reportQueryOptions(deps, 'inventory', { from: '2026-10-01', to: '2026-10-01', lowStock: true });
  expect(normal.queryKey).not.toEqual(filtered.queryKey);
  await cache.fetchQuery(normal);
  await cache.fetchQuery(filtered);
  expect(requests[0]!.searchParams.has('lowStock')).toBe(false);
  expect(requests[1]!.searchParams.get('lowStock')).toBe('true');
  cache.clear();
});

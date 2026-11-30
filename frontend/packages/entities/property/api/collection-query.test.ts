import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { roomCollectionQueryOptions, roomTypeCollectionQueryOptions } from './collection-query';
const room = (id: string) => ({
  id,
  accommodationId: 'a',
  code: id,
  name: null,
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  roomTypeId: 'type',
  floorId: 'floor',
  roomStatusId: 'status',
});
it('shares canonical filtered snapshots, deduplicates page boundaries and separates session scopes', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    const page = Number(new URL(String(url)).searchParams.get('page'));
    return Response.json({
      items: page ? [room('one'), room('two')] : [room('one')],
      page,
      size: 100,
      hasNext: page === 0,
    });
  });
  const d = {
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    sessionScope: 's',
    accommodationId: 'a',
  };
  const query = roomCollectionQueryOptions(d);
  const cache = new QueryClient();
  expect(query.queryKey).toEqual(roomCollectionQueryOptions(d, { active: true }).queryKey);
  expect(query.queryKey).not.toEqual(roomCollectionQueryOptions(d, { includeInactive: true }).queryKey);
  expect(query.queryKey).not.toEqual(roomCollectionQueryOptions({ ...d, sessionScope: 'other' }).queryKey);
  expect((await cache.fetchQuery(query)).map((item) => item.id)).toEqual(['one', 'two']);
  expect(fetcher).toHaveBeenCalledTimes(2);
  cache.clear();
});
it('cancels a collection between pages without exposing a partial snapshot', async () => {
  const cache = new QueryClient();
  let abort!: AbortSignal;
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    abort = init!.signal!;
    await cache.cancelQueries();
    return Response.json({ items: [room('one')], page: 0, size: 100, hasNext: true });
  });
  const d = {
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    sessionScope: 's',
    accommodationId: 'a',
  };
  const query = roomCollectionQueryOptions(d);
  await expect(cache.fetchQuery(query)).rejects.toThrow();
  expect(abort.aborted).toBe(true);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(cache.getQueryData(query.queryKey)).toBeUndefined();
  cache.clear();
});

it('collects every room-type page including inactive catalog entries for administration', async () => {
  const type = (id: string, isActive: boolean) => ({
    id,
    accommodationId: 'a',
    code: id,
    name: id,
    isActive,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    standardAdult: 2,
    standardChildren: 0,
    maxAdult: 3,
    maxChildren: 1,
  });
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    const request = new URL(String(url));
    expect(request.pathname).toBe('/api/property/accommodations/a/room-types');
    expect(request.searchParams.get('includeInactive')).toBe('true');
    const page = Number(request.searchParams.get('page'));
    return Response.json({
      items: page ? [type('old', false)] : [type('new', true)],
      page,
      size: 100,
      hasNext: page === 0,
    });
  });
  const cache = new QueryClient();
  const query = roomTypeCollectionQueryOptions(
    { client: createHttpClient({ baseUrl: 'https://api.test', fetcher }), sessionScope: 'owner', accommodationId: 'a' },
    { includeInactive: true },
  );
  expect((await cache.fetchQuery(query)).map((item) => item.id)).toEqual(['new', 'old']);
  expect(fetcher).toHaveBeenCalledTimes(2);
  cache.clear();
});

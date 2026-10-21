import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { seasonCollectionQueryOptions, seasonKeys } from '@repo/entities/pricing';
import { manageSeasonMutations, seasonInputSchema } from './index';

const season = {
  id: 'season/1',
  name: 'Tết 2027',
  roomTypeId: null,
  fromDate: '2027-02-05',
  toDate: '2027-02-12',
  deltaPct: 30,
  isActive: true,
  createdAt: '2026-09-25T02:00:00Z',
  updatedAt: '2026-09-25T02:00:00Z',
};
const input = {
  name: '  Tết 2027 ',
  roomTypeId: null,
  fromDate: '2027-02-05',
  toDate: '2027-02-12',
  deltaPct: 30,
  isActive: true,
};

function setup() {
  const seen: { url: string; method?: string; body?: unknown }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, init) => {
      seen.push({
        url: String(url),
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return Response.json(season, { status: init?.method === 'POST' ? 201 : 200 });
    },
  });
  const queryClient = new QueryClient();
  const key = seasonKeys.collection('s', 'hotel/1');
  queryClient.setQueryData(key, []);
  const mutations = manageSeasonMutations({ client, queryClient, sessionScope: 's', accommodationId: 'hotel/1' });
  return { seen, queryClient, key, mutations };
}

describe('manage season', () => {
  it('collects every page of seasons', async () => {
    const pages = [
      { items: [season], page: 0, size: 100, hasNext: true },
      {
        items: [{ ...season, id: 'season/2', roomTypeId: 'type/1', deltaPct: -20 }],
        page: 1,
        size: 100,
        hasNext: false,
      },
    ];
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json(pages[urls.length - 1]);
      },
    });
    const cache = new QueryClient();
    const seasons = await cache.fetchQuery(
      seasonCollectionQueryOptions({ client, sessionScope: 's', accommodationId: 'hotel/1' }),
    );
    expect(seasons.map((s) => [s.id, s.roomTypeId])).toEqual([
      ['season/1', null],
      ['season/2', 'type/1'],
    ]);
    expect(urls.map((url) => new URL(url).searchParams.get('page'))).toEqual(['0', '1']);
    cache.clear();
  });

  it('creates, edits with every field and deletes, refreshing the season list each time', async () => {
    const { seen, queryClient, key, mutations } = setup();
    await mutations.create.mutationFn!(input, undefined as never);
    await mutations.update.mutationFn!({ id: 'season/1', input }, undefined as never);
    await mutations.remove.mutationFn!('season/1', undefined as never);
    expect(seen.map((r) => [r.method, r.url])).toEqual([
      ['POST', 'https://api.test/api/pricing/accommodations/hotel%2F1/seasons'],
      ['PATCH', 'https://api.test/api/pricing/accommodations/hotel%2F1/seasons/season%2F1'],
      ['DELETE', 'https://api.test/api/pricing/accommodations/hotel%2F1/seasons/season%2F1'],
    ]);
    // The name is trimmed and a null room type is sent explicitly so an edit can widen the season.
    expect(seen[1]?.body).toEqual({ ...input, name: 'Tết 2027' });
    await mutations.remove.onSuccess!(season, 'season/1', undefined, undefined as never);
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    queryClient.clear();
  });

  it('refuses a reversed range, a short name and a change outside −90..500 %', () => {
    expect(seasonInputSchema.safeParse({ ...input, toDate: '2027-02-04' }).success).toBe(false);
    expect(seasonInputSchema.safeParse({ ...input, name: ' A ' }).success).toBe(false);
    expect(seasonInputSchema.safeParse({ ...input, deltaPct: -91 }).success).toBe(false);
    expect(seasonInputSchema.safeParse({ ...input, deltaPct: 501 }).success).toBe(false);
    expect(seasonInputSchema.safeParse({ ...input, toDate: input.fromDate }).success).toBe(true);
  });
});

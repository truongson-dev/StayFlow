import { describe, expect, it } from 'vitest';
import { QueryClient, MutationObserver } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { propertyKeys } from '@repo/entities/property';
import { staffKeys } from '@repo/entities/staff';
import { updateAccommodationMutationOptions } from './index';
const accommodation = {
  id: 'a/b',
  ownerId: 'owner',
  name: 'Hotel',
  code: 'hotel',
  type: 'hotel',
  address: null,
  hotline: null,
  email: null,
  status: 'active',
  deletedAt: null,
  timeZone: 'Asia/Ho_Chi_Minh',
  pmsProfileId: 'StayFlow',
  createdAt: '2026-09-08T00:00:00Z',
  updatedAt: '2026-09-08T00:00:00Z',
};
const input = { name: 'Hotel', code: 'hotel', type: 'hotel' };

describe('update accommodation', () => {
  it('PUTs full fields and refreshes detail, lists and staff activities only', async () => {
    const cache = new QueryClient();
    const detail = propertyKeys.accommodation('s', 'a/b');
    const activities = staffKeys.activitiesPage('s', 'a/b');
    const other = propertyKeys.accommodation('s', 'other');
    for (const key of [detail, activities, other]) cache.setQueryData(key, {});
    const requests: { url: string; init?: RequestInit }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init });
        return Response.json(accommodation);
      },
    });
    const observer = new MutationObserver(
      cache,
      updateAccommodationMutationOptions({
        client,
        queryClient: cache,
        sessionScope: 's',
        accommodationId: 'a/b',
        getScope: () => 's',
      }),
    );
    await observer.mutate({ ...input, email: null });
    expect(requests[0]?.url).toBe('https://api.test/api/property/accommodations/a%2Fb');
    expect(requests[0]?.init?.method).toBe('PUT');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ ...input, email: null });
    expect(cache.getQueryState(detail)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(activities)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(other)?.isInvalidated).toBe(false);
    cache.clear();
  });
  it('ignores a late response after session change without repopulating cleared cache', async () => {
    let scope = 's';
    let finish: (response: Response) => void = () => {};
    const cache = new QueryClient();
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    });
    const observer = new MutationObserver(
      cache,
      updateAccommodationMutationOptions({
        client,
        queryClient: cache,
        sessionScope: 's',
        accommodationId: 'a/b',
        getScope: () => scope,
      }),
    );
    const pending = observer.mutate(input);
    await new Promise((resolve) => setTimeout(resolve, 0));
    cache.clear();
    scope = 'new';
    const key = propertyKeys.accommodation('new', 'a/b');
    cache.setQueryData(key, accommodation);
    finish(Response.json(accommodation));
    await expect(pending).rejects.toThrow('Session changed');
    expect(cache.getQueryState(key)?.isInvalidated).toBe(false);
    expect(cache.getQueryData(propertyKeys.accommodation('s', 'a/b'))).toBeUndefined();
    cache.clear();
  });
});

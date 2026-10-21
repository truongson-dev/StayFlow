import { expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { taskTimelineQueryOptions } from './collection-query';
import { createHttpClient } from '@repo/shared/api';
import { taskActivityFeedQueryOptions, taskKeys, taskOfferQueryOptions } from './task-query';

it('keeps task timelines separate and uses their existing page size', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [], page: 0, size: 20, hasNext: false }));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const cache = new QueryClient();
  await cache.fetchInfiniteQuery(taskActivityFeedQueryOptions(client, 's', 'h', 't'));
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('/tasks/t/activities?page=0&size=20');
  expect(cache.getQueryData(taskKeys.activityFeed('s', 'h', 'other'))).toBeUndefined();
  await cache.invalidateQueries({ queryKey: taskKeys.activities('s', 'h', 't') });
  expect(cache.getQueryState(taskKeys.activityFeed('s', 'h', 't'))?.isInvalidated).toBe(true);
  cache.clear();
});
it('reads how an offer ended under the task detail so task invalidation refreshes it', async () => {
  const offer = {
    id: 't',
    roomId: 'room',
    category: 'house-keeping',
    content: 'Clean',
    status: 'claimed',
    ownerStaffId: 'staff-a',
    ownerName: 'Lan',
    updatedAt: '2026-10-04T08:00:00Z',
  };
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(offer));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const cache = new QueryClient();
  expect(await cache.fetchQuery(taskOfferQueryOptions(client, 's', 'h', 't'))).toEqual(offer);
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('/api/task/accommodations/h/tasks/t/offer');
  await cache.invalidateQueries({ queryKey: taskKeys.detail('s', 'h', 't') });
  expect(cache.getQueryState(taskKeys.offer('s', 'h', 't'))?.isInvalidated).toBe(true);
  cache.clear();
});

it('refreshes an open timeline by server revision, retaining task-prefix invalidation', async () => {
  const created = {
    id: 'created',
    action: 'created',
    actorStaffId: null,
    actorReservationId: null,
    details: {},
    occurredAt: '2026-10-30T01:00:00Z',
  };
  const escalated = {
    ...created,
    id: 'escalated',
    action: 'escalated',
    occurredAt: '2026-10-30T01:17:00Z',
    routingReason: 'overdue_unclaimed',
    routingThresholdMinutes: 17,
  };
  let items = [created];
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items, page: 0, size: 100, hasNext: false }));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const d = { client, sessionScope: 's', accommodationId: 'h' };
  const initial = taskTimelineQueryOptions(d, 't', created.occurredAt);
  const observer = new QueryObserver(cache, initial);
  const unsubscribe = observer.subscribe(() => undefined);
  try {
    await vi.waitFor(() => expect(observer.getCurrentResult().data?.items).toEqual([created]));
    observer.setOptions(taskTimelineQueryOptions(d, 't', created.occurredAt));
    expect(fetcher).toHaveBeenCalledTimes(1);
    items = [escalated, created];
    const revised = taskTimelineQueryOptions(d, 't', escalated.occurredAt);
    observer.setOptions(revised);
    await vi.waitFor(() => expect(observer.getCurrentResult().data?.items).toEqual([created, escalated]));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(cache.getQueryData(initial.queryKey)?.items).toEqual([created]);
    await cache.invalidateQueries({ queryKey: taskKeys.detail('s', 'h', 't') });
    expect(fetcher).toHaveBeenCalledTimes(3);
  } finally {
    unsubscribe();
    cache.clear();
  }
});

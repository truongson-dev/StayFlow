import { expect, it, vi } from 'vitest';
import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { channelFeedQueryOptions, conversationKeys, latestMessagesQueryOptions } from './conversation-query';

it('follows channel cursors and separates task-specific feeds while preserving list invalidation', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) =>
    Response.json({ items: [], nextAfterId: new URL(String(url)).searchParams.has('afterId') ? null : 'next' }),
  );
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const cache = new QueryClient();
  const options = channelFeedQueryOptions(client, 's', 'h', 'task');
  const observer = new InfiniteQueryObserver(cache, options);
  await observer.refetch();
  await observer.fetchNextPage();
  expect(observer.getCurrentResult().hasNextPage).toBe(false);
  const url = new URL(String(fetcher.mock.calls[1]?.[0]));
  expect(Object.fromEntries(url.searchParams)).toEqual({ afterId: 'next', limit: '30', taskId: 'task' });
  expect(cache.getQueryData(conversationKeys.feed('s', 'h'))).toBeUndefined();
  expect(cache.getQueryData(conversationKeys.feed('other', 'h', 'task'))).toBeUndefined();
  await cache.invalidateQueries({ queryKey: conversationKeys.lists('s', 'h') });
  expect(cache.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  cache.clear();
});
it('resumes the latest window from its own cached cursor and invalidates with message mutations', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json([]));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const cache = new QueryClient();
  const options = latestMessagesQueryOptions(client, cache, 's', 'h', 'c');
  cache.setQueryData(options.queryKey, { items: [], startCursor: 'previous' });
  await cache.fetchQuery(options);
  expect(new URL(String(fetcher.mock.calls[0]?.[0])).searchParams.get('afterId')).toBe('previous');
  await cache.invalidateQueries({ queryKey: conversationKeys.messages('s', 'h', 'c') });
  expect(cache.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  expect(cache.getQueryData(conversationKeys.latestMessages('s', 'h', 'other'))).toBeUndefined();
  cache.clear();
});
it('reads the newest message a channel row previews, and a channel without one', async () => {
  const channel = {
    id: 'c',
    accommodationId: 'h',
    taskId: null,
    name: 'Buồng phòng',
    description: null,
    sortOrder: 0,
    active: true,
    voiceOpen: false,
    createdAt: '2026-10-05T01:00:00Z',
    updatedAt: '2026-10-05T01:00:00Z',
  };
  const lastMessage = {
    id: 'm',
    channelId: 'c',
    senderStaffId: 'staff',
    senderReservationId: null,
    senderName: 'Lan',
    body: 'Phòng 101 đã xong',
    clientMessageId: 'k',
    createdAt: '2026-10-05T02:00:00Z',
    updatedAt: '2026-10-05T02:00:00Z',
    attachments: [],
  };
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      items: [
        { ...channel, lastMessage },
        { ...channel, id: 'd', lastMessage: null },
      ],
      nextAfterId: null,
    }),
  );
  const cache = new QueryClient();
  const page = await cache.fetchInfiniteQuery(
    channelFeedQueryOptions(createHttpClient({ baseUrl: 'https://test.invalid', fetcher }), 's', 'h'),
  );
  expect(page.pages[0]?.items.map((item) => item.lastMessage?.body ?? null)).toEqual(['Phòng 101 đã xong', null]);
  cache.clear();
});

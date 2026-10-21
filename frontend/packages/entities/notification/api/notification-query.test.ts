import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { adminNotificationFeedQueryOptions } from './admin-notification-query';
import { agencyNotificationFeedQueryOptions } from './agency-notification-query';
import { notificationFeedQueryOptions } from './notification-query';

const page = { items: [], nextCursor: null };
const requestOf = async (
  read: (client: ReturnType<typeof createHttpClient>, cache: QueryClient) => Promise<unknown>,
) => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(page));
  const cache = new QueryClient();
  await read(createHttpClient({ baseUrl: 'https://test.invalid', fetcher }), cache);
  cache.clear();
  return new URL(String(fetcher.mock.calls[0]?.[0])).searchParams;
};

it('asks the hotel inbox for the unread notifications only when the unread tab is chosen', async () => {
  const unread = await requestOf((client, cache) =>
    cache.fetchInfiniteQuery(notificationFeedQueryOptions(client, 's', 'hotel', true)),
  );
  const all = await requestOf((client, cache) =>
    cache.fetchInfiniteQuery(notificationFeedQueryOptions(client, 's', 'hotel', false)),
  );
  expect(unread.get('unreadOnly')).toBe('true');
  expect(all.get('unreadOnly')).toBe('false');
});

it('asks the Agency inbox for the unread notifications only when the unread tab is chosen', async () => {
  const unread = await requestOf((client, cache) =>
    cache.fetchInfiniteQuery(agencyNotificationFeedQueryOptions(client, 's', true)),
  );
  const all = await requestOf((client, cache) =>
    cache.fetchInfiniteQuery(agencyNotificationFeedQueryOptions(client, 's', false)),
  );
  expect(unread.get('unreadOnly')).toBe('true');
  expect(all.get('unreadOnly')).toBe('false');
});

it('asks the Admin inbox for the unread notifications only when the unread tab is chosen', async () => {
  const unread = await requestOf((client, cache) =>
    cache.fetchInfiniteQuery(adminNotificationFeedQueryOptions(client, 's', true)),
  );
  const all = await requestOf((client, cache) =>
    cache.fetchInfiniteQuery(adminNotificationFeedQueryOptions(client, 's', false)),
  );
  expect(unread.get('unreadOnly')).toBe('true');
  expect(all.get('unreadOnly')).toBe('false');
});

it('keeps the unread and whole-inbox feeds apart in the cache so a tab switch never shows the other tab', () => {
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher: vi.fn<typeof fetch>() });
  expect(notificationFeedQueryOptions(client, 's', 'hotel', true).queryKey).not.toEqual(
    notificationFeedQueryOptions(client, 's', 'hotel', false).queryKey,
  );
});

import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { createAdminNotificationApi } from './admin-notification-api';
export const adminNotificationKeys = {
  scope: (scope: string) => ['admin-notification', scope] as const,
  feed: (scope: string, unreadOnly = false) => [...adminNotificationKeys.scope(scope), 'feed', unreadOnly] as const,
  unread: (scope: string) => [...adminNotificationKeys.scope(scope), 'unread'] as const,
};
export function adminNotificationFeedQueryOptions(client: HttpClient, scope: string, unreadOnly = false) {
  return infiniteQueryOptions({
    queryKey: adminNotificationKeys.feed(scope, unreadOnly),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      createAdminNotificationApi(client).list({ cursor: pageParam, unreadOnly, limit: 30 }, signal),
    getNextPageParam: (page, _pages, pageParam, pageParams) =>
      page.nextCursor && page.nextCursor !== pageParam && !pageParams.includes(page.nextCursor)
        ? page.nextCursor
        : undefined,
  });
}
export function unreadAdminNotificationCountQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: adminNotificationKeys.unread(scope),
    queryFn: ({ signal }) => createAdminNotificationApi(client).unreadCount(signal),
  });
}

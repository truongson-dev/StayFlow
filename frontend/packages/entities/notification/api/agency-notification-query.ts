import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { createAgencyNotificationApi } from './agency-notification-api';
export const agencyNotificationKeys = {
  scope: (scope: string) => ['agency-notification', scope] as const,
  feed: (scope: string, unreadOnly = false) => [...agencyNotificationKeys.scope(scope), 'feed', unreadOnly] as const,
  unread: (scope: string) => [...agencyNotificationKeys.scope(scope), 'unread'] as const,
};
export function agencyNotificationFeedQueryOptions(client: HttpClient, scope: string, unreadOnly = false) {
  return infiniteQueryOptions({
    queryKey: agencyNotificationKeys.feed(scope, unreadOnly),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      createAgencyNotificationApi(client).list({ cursor: pageParam, unreadOnly, limit: 30 }, signal),
    getNextPageParam: (page, _pages, pageParam, pageParams) =>
      page.nextCursor && page.nextCursor !== pageParam && !pageParams.includes(page.nextCursor)
        ? page.nextCursor
        : undefined,
  });
}
export function unreadAgencyNotificationCountQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: agencyNotificationKeys.unread(scope),
    queryFn: ({ signal }) => createAgencyNotificationApi(client).unreadCount(signal),
  });
}

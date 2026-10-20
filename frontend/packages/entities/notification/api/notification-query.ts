import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { NotificationKind } from '../model/notification';
import { createNotificationApi, excludedKindsQuery } from './notification-api';
/** A client that leaves kinds out reads a different listing and count, so they key apart. */
const excluding = (kinds: readonly NotificationKind[]) => {
  const value = excludedKindsQuery(kinds);
  return value ? [{ excludeKinds: value }] : [];
};
export const notificationKeys = {
  scope: (scope: string, accommodationId: string) => ['notification', scope, accommodationId] as const,
  feed: (scope: string, accommodationId: string, unreadOnly = false, excludeKinds: readonly NotificationKind[] = []) =>
    [...notificationKeys.scope(scope, accommodationId), 'feed', unreadOnly, ...excluding(excludeKinds)] as const,
  unread: (scope: string, accommodationId: string, excludeKinds: readonly NotificationKind[] = []) =>
    [...notificationKeys.scope(scope, accommodationId), 'unread', ...excluding(excludeKinds)] as const,
};
export function notificationFeedQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  unreadOnly = false,
  excludeKinds: readonly NotificationKind[] = [],
) {
  return infiniteQueryOptions({
    queryKey: notificationKeys.feed(scope, accommodationId, unreadOnly, excludeKinds),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      createNotificationApi(client).list(
        accommodationId,
        { cursor: pageParam, unreadOnly, limit: 30, excludeKinds },
        signal,
      ),
    getNextPageParam: (page, _pages, pageParam, pageParams) =>
      page.nextCursor && page.nextCursor !== pageParam && !pageParams.includes(page.nextCursor)
        ? page.nextCursor
        : undefined,
  });
}
export function unreadNotificationCountQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  excludeKinds: readonly NotificationKind[] = [],
) {
  return queryOptions({
    queryKey: notificationKeys.unread(scope, accommodationId, excludeKinds),
    queryFn: ({ signal }) => createNotificationApi(client).unreadCount(accommodationId, signal, excludeKinds),
  });
}

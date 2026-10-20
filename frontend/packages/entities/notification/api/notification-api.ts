import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { notificationPageSchema, unreadNotificationCountSchema, type NotificationKind } from '../model/notification';
export function notificationPath(accommodationId: string) {
  return `/api/notification/accommodations/${encodeURIComponent(accommodationId)}/notifications`;
}
export function notificationStreamPath(accommodationId: string) {
  return `/api/notification/accommodations/${encodeURIComponent(accommodationId)}/stream`;
}
/** The `excludeKinds` query value: kinds the server leaves out of a listing, a count or a read-all; none sends nothing. */
export function excludedKindsQuery(kinds: readonly NotificationKind[] = []) {
  return kinds.length ? [...kinds].sort().join(',') : undefined;
}
export function createNotificationApi(client: HttpClient) {
  return {
    async list(
      accommodationId: string,
      input: { cursor?: string; unreadOnly?: boolean; limit?: number; excludeKinds?: readonly NotificationKind[] } = {},
      signal?: AbortSignal,
    ) {
      const { excludeKinds, ...query } = input;
      return unwrapApiResult(
        await client.request(notificationPath(accommodationId), notificationPageSchema, {
          query: { ...query, excludeKinds: excludedKindsQuery(excludeKinds) },
          signal,
          cache: 'no-store',
        }),
      );
    },
    async unreadCount(accommodationId: string, signal?: AbortSignal, excludeKinds?: readonly NotificationKind[]) {
      return unwrapApiResult(
        await client.request(`${notificationPath(accommodationId)}/unread-count`, unreadNotificationCountSchema, {
          query: { excludeKinds: excludedKindsQuery(excludeKinds) },
          signal,
          cache: 'no-store',
        }),
      );
    },
  };
}
/** Reads the hotel inbox newest first, a page of 100 per call, for discovering which notifications are new. */
export function notificationArrivalReader(
  client: HttpClient,
  accommodationId: string,
  excludeKinds?: readonly NotificationKind[],
) {
  return (cursor?: string) => createNotificationApi(client).list(accommodationId, { cursor, limit: 100, excludeKinds });
}

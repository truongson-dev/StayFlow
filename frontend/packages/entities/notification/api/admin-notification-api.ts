import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { adminNotificationPageSchema } from '../model/admin-notification';
import { unreadNotificationCountSchema } from '../model/notification';
export const adminNotificationPath = '/api/notification/admin/notifications';
export const adminNotificationStreamPath = '/api/notification/admin/stream';
export function createAdminNotificationApi(client: HttpClient) {
  return {
    async list(input: { cursor?: string; unreadOnly?: boolean; limit?: number } = {}, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(adminNotificationPath, adminNotificationPageSchema, {
          query: { ...input },
          signal,
          cache: 'no-store',
        }),
      );
    },
    async unreadCount(signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(`${adminNotificationPath}/unread-count`, unreadNotificationCountSchema, {
          signal,
          cache: 'no-store',
        }),
      );
    },
  };
}
/** Reads the Admin inbox newest first, a page of 100 per call, for discovering which notifications are new. */
export function adminNotificationArrivalReader(client: HttpClient) {
  return (cursor?: string) => createAdminNotificationApi(client).list({ cursor, limit: 100 });
}

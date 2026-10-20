import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { agencyNotificationPageSchema } from '../model/agency-notification';
import { unreadNotificationCountSchema } from '../model/notification';
export const agencyNotificationPath = '/api/notification/agency/notifications';
export const agencyNotificationStreamPath = '/api/notification/agency/stream';
export function createAgencyNotificationApi(client: HttpClient) {
  return {
    async list(input: { cursor?: string; unreadOnly?: boolean; limit?: number } = {}, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(agencyNotificationPath, agencyNotificationPageSchema, {
          query: { ...input },
          signal,
          cache: 'no-store',
        }),
      );
    },
    async unreadCount(signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(`${agencyNotificationPath}/unread-count`, unreadNotificationCountSchema, {
          signal,
          cache: 'no-store',
        }),
      );
    },
  };
}
/** Reads the Agency inbox newest first, a page of 100 per call, for discovering which notifications are new. */
export function agencyNotificationArrivalReader(client: HttpClient) {
  return (cursor?: string) => createAgencyNotificationApi(client).list({ cursor, limit: 100 });
}

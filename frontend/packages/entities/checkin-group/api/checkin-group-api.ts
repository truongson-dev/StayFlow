import type { HttpClient } from '@repo/shared/api';
import { checkinGroupSchema } from '../model/checkin-group.schema';

/** Public PWA API root; after creation the group is named only by the `X-Group-Token` header the runtime adds. */
export const checkinGroupPath = (accommodationId: string) =>
  `/api/guest/public/accommodations/${encodeURIComponent(accommodationId)}/checkin-groups`;

export function createCheckinGroupApi(client: HttpClient) {
  return {
    getOwn: (accommodationId: string, signal?: AbortSignal) =>
      client.request(`${checkinGroupPath(accommodationId)}/me`, checkinGroupSchema, {
        signal,
        cache: 'no-store',
        omitAuthorization: true,
      }),
  };
}

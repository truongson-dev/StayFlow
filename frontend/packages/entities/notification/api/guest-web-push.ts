import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
export const guestWebPushPath = '/api/notification/guest-web-push';
const configSchema = z.object({
  enabled: z.boolean(),
  applicationServerKey: z.string().nullable(),
  subscribed: z.boolean(),
});
const targetSchema = z.object({
  taskId: z.string().nullable(),
  checkoutReservationId: z.string().nullable(),
  channelId: z.string(),
  messageId: z.string(),
});
export type GuestPushTarget = z.infer<typeof targetSchema>;
export function guestPushConfigQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: ['guest-web-push', scope],
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(`${guestWebPushPath}/config`, configSchema, { signal, cache: 'no-store' })),
    retry: false,
  });
}

export async function resolveGuestPushNotification(client: HttpClient, id: string) {
  return unwrapApiResult(
    await client.request(`${guestWebPushPath}/notifications/${encodeURIComponent(id)}`, targetSchema, {
      cache: 'no-store',
    }),
  );
}

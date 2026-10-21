import { mutationOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { guestWebPushPath } from '@repo/entities/notification';
export interface GuestPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export interface SubscribeGuestPushInput {
  subscription: GuestPushSubscription;
  language: string;
}
/** Registers this browser's push subscription for the guest device; it is never retried automatically. */
export function subscribeGuestPushMutationOptions(client: HttpClient) {
  return mutationOptions({
    retry: false,
    mutationFn: async ({ subscription, language }: SubscribeGuestPushInput) =>
      unwrapApiResult(
        await client.requestVoid(`${guestWebPushPath}/subscription`, {
          method: 'PUT',
          json: { ...subscription, language },
        }),
      ),
  });
}
/** Tells the server which staff messages the guest has now seen, so it stops pushing them; batches of 100 ids. */
export function acknowledgeGuestMessagesMutationOptions(client: HttpClient) {
  return mutationOptions({
    retry: false,
    mutationFn: async (messageIds: readonly string[]) => {
      const ids = [...new Set(messageIds)];
      for (let start = 0; start < ids.length; start += 100)
        unwrapApiResult(
          await client.requestVoid(`${guestWebPushPath}/acknowledgements`, {
            method: 'POST',
            json: { messageIds: ids.slice(start, start + 100) },
          }),
        );
    },
  });
}

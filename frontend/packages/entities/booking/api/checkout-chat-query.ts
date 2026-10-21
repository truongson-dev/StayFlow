import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { bookingPath } from './booking-api';

export const checkoutChatSchema = z.object({
  channelId: z.uuid(),
  // Staff IDs are opaque strings in the backend (including development catalog IDs).
  receptionist: z.object({ id: z.string().min(1), name: z.string() }),
  readOnly: z.boolean(),
});
export type CheckoutChat = z.infer<typeof checkoutChatSchema>;
export interface CheckoutChatScope {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  bookingId: string;
  bookingRoomId: string;
}
export const checkoutChatPath = (scope: Omit<CheckoutChatScope, 'client' | 'sessionScope'>) =>
  bookingPath(
    scope.accommodationId,
    `/bookings/${encodeURIComponent(scope.bookingId)}/rooms/${encodeURIComponent(scope.bookingRoomId)}/checkout-chat`,
  );
export const checkoutChatKeys = {
  /** Every room's checkout conversation of one booking. */
  booking: (sessionScope: string, accommodationId: string, bookingId: string) =>
    ['checkout-chat', sessionScope, accommodationId, bookingId] as const,
  status: (scope: Omit<CheckoutChatScope, 'client'>) =>
    ['checkout-chat', scope.sessionScope, scope.accommodationId, scope.bookingId, scope.bookingRoomId] as const,
};
/** 204 means that this room has no claimed conversation for its current checkout attempt. */
export function checkoutChatQueryOptions(scope: CheckoutChatScope) {
  return queryOptions({
    queryKey: checkoutChatKeys.status(scope),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await scope.client.request(checkoutChatPath(scope), checkoutChatSchema.optional(), {
          signal,
          cache: 'no-store',
        }),
      ) ?? null,
    retry: false,
  });
}

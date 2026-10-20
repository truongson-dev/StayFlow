import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { reservationKeys, reservationPath, reservationCheckoutChatSchema } from '@repo/entities/reservation';
import { conversationKeys } from '@repo/entities/conversation';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
export interface ClaimReservationCheckoutChatDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  reservationId: string;
}
export function claimReservationCheckoutChatMutationOptions(d: ClaimReservationCheckoutChatDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async () =>
      unwrapApiResult(
        await d.client.request(
          reservationPath(d.accommodationId, `/${encodeURIComponent(d.reservationId)}/checkout-chat/claim`),
          reservationCheckoutChatSchema,
          { method: 'POST', cache: 'no-store' },
        ),
      ),
    onSuccess: async (chat) => {
      d.queryClient.setQueryData(
        reservationKeys.checkoutChat(d.sessionScope, d.accommodationId, d.reservationId),
        chat,
      );
      await Promise.all([
        d.queryClient.invalidateQueries({
          queryKey: reservationKeys.checkout(d.sessionScope, d.accommodationId, d.reservationId),
        }),
        d.queryClient.invalidateQueries({ queryKey: conversationKeys.scope(d.sessionScope, d.accommodationId) }),
      ]);
    },
    onError: async () => {
      await d.queryClient.invalidateQueries({
        queryKey: reservationKeys.checkoutChat(d.sessionScope, d.accommodationId, d.reservationId),
      });
    },
  });
}

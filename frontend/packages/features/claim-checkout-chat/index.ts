import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { checkoutChatKeys, checkoutChatPath, checkoutChatSchema, type CheckoutChatScope } from '@repo/entities/booking';
import { conversationKeys } from '@repo/entities/conversation';
import { unwrapApiResult } from '@repo/shared/api';

export type ClaimCheckoutChatDependencies = CheckoutChatScope & { queryClient: QueryClient };
/** Explicit ownership; a concurrent claim is resolved by the server, never overwritten locally. */
export function claimCheckoutChatMutationOptions(scope: ClaimCheckoutChatDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async () =>
      unwrapApiResult(
        await scope.client.request(`${checkoutChatPath(scope)}/claim`, checkoutChatSchema, {
          method: 'POST',
          cache: 'no-store',
        }),
      ),
    onSuccess: async (chat) => {
      scope.queryClient.setQueryData(checkoutChatKeys.status(scope), chat);
      await scope.queryClient.invalidateQueries({
        queryKey: conversationKeys.scope(scope.sessionScope, scope.accommodationId),
      });
    },
    onError: async () => {
      await scope.queryClient.invalidateQueries({ queryKey: checkoutChatKeys.status(scope) });
    },
  });
}

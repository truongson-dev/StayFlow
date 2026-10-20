import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { channelMembershipPath, channelMembershipSchema, conversationKeys } from '@repo/entities/conversation';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
export interface ChannelMembershipDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  channelId: string;
}
function membershipMutationOptions(deps: ChannelMembershipDependencies, action: 'join' | 'leave') {
  return mutationOptions({
    retry: false,
    mutationFn: async () =>
      unwrapApiResult(
        await deps.client.request(
          `${channelMembershipPath(deps.accommodationId, deps.channelId)}/${action}`,
          channelMembershipSchema,
          { method: 'POST' },
        ),
      ),
    onSuccess: async () => {
      await deps.queryClient.invalidateQueries({
        queryKey: conversationKeys.detail(deps.sessionScope, deps.accommodationId, deps.channelId),
      });
    },
  });
}
export function joinChannelMutationOptions(deps: ChannelMembershipDependencies) {
  return membershipMutationOptions(deps, 'join');
}
export function leaveChannelMutationOptions(deps: ChannelMembershipDependencies) {
  return membershipMutationOptions(deps, 'leave');
}

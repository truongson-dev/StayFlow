import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { conversationKeys } from '@repo/entities/conversation';
import { staffKeys } from '@repo/entities/staff';
import { createChannel } from '../api/channel-action';
import type { CreateChannelInput } from './channel-input';
export function createChannelMutationOptions(deps: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}) {
  const { client, queryClient, sessionScope, accommodationId } = deps;
  return mutationOptions({
    mutationFn: (input: CreateChannelInput) => createChannel(client, accommodationId, input),
    retry: false,
    // All three channel administration services append staff activity. Scoped invalidation
    // does not insert late responses into a newly established session cache.
    onSuccess: async (channel) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationKeys.lists(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: conversationKeys.detail(sessionScope, accommodationId, channel.id) }),
        queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
      ]);
    },
  });
}

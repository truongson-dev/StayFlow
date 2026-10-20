import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { conversationKeys } from '@repo/entities/conversation';
import { staffKeys } from '@repo/entities/staff';
import { archiveChannel } from '../api/channel-action';

export function archiveChannelMutationOptions(deps: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  channelId: string;
}) {
  const { client, queryClient, sessionScope, accommodationId, channelId } = deps;
  return mutationOptions({
    mutationFn: () => archiveChannel(client, accommodationId, channelId),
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

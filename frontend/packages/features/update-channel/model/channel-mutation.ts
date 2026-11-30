import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { conversationKeys } from '@repo/entities/conversation';
import { staffKeys } from '@repo/entities/staff';
import { updateChannel } from '../api/channel-action';
import type { UpdateChannelInput } from './channel-input';
export function updateChannelMutationOptions(deps: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  channelId: string;
}) {
  const { client, queryClient, sessionScope, accommodationId, channelId } = deps;
  return mutationOptions({
    mutationFn: (input: UpdateChannelInput) => updateChannel(client, accommodationId, channelId, input),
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

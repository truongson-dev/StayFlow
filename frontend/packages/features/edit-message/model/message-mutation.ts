import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { conversationKeys } from '@repo/entities/conversation';
import { editMessage } from '../api/message-action';
import type { EditMessageInput } from './message-input';
export function editMessageMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  channelId,
}: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  channelId: string;
}) {
  return mutationOptions({
    mutationFn: ({ messageId, ...input }: EditMessageInput & { messageId: string }) =>
      editMessage(client, accommodationId, channelId, messageId, input),
    retry: false,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: conversationKeys.messages(sessionScope, accommodationId, channelId) }),
  });
}

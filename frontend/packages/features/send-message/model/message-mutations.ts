import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { runAbortable } from '@repo/shared/lib';
import type { HttpClient } from '@repo/shared/api';
import type { MultipartPort } from '@repo/shared/platform';
import { conversationKeys } from '@repo/entities/conversation';
import { createSendMessageActions } from '../api/message-action';
import type { SendTextMessageInput, SendMediaMessageInput } from './message-input';
export interface SendMessageDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  channelId: string;
  multipart: MultipartPort;
  /** One deadline for preparation and POST; acknowledged sends refresh in the background. */
  timeoutMs?: number;
}
export function sendMessageMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  channelId,
  multipart,
  timeoutMs,
}: SendMessageDependencies) {
  const actions = createSendMessageActions(client, accommodationId, channelId, multipart);
  const onSuccess = () => {
    const refresh = queryClient.invalidateQueries({
      queryKey: conversationKeys.messages(sessionScope, accommodationId, channelId),
    });
    // Preserve existing callers' awaited refresh. Deadline callers finish at POST
    // acknowledgement: history query state owns refresh failures, never the draft.
    if (timeoutMs === undefined) return refresh;
    void refresh.catch(() => undefined);
  };
  return {
    text: mutationOptions({
      mutationFn: (input: SendTextMessageInput) => runAbortable((signal) => actions.text(input, signal), { timeoutMs }),
      retry: false,
      onSuccess,
    }),
    media: mutationOptions({
      mutationFn: (input: SendMediaMessageInput) =>
        runAbortable((signal) => actions.media(input, signal), { timeoutMs }),
      retry: false,
      onSuccess,
    }),
  };
}

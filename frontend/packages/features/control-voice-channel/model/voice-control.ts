import { createVoiceControlActions } from '../api/voice-control-api';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { voiceSessionKeys } from '@repo/entities/voice-session';
import { conversationKeys } from '@repo/entities/conversation';
import { staffKeys } from '@repo/entities/staff';
export function voiceControlMutationOptions({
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
  const actions = createVoiceControlActions(client, accommodationId, channelId);
  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: conversationKeys.lists(sessionScope, accommodationId) }),
      queryClient.invalidateQueries({ queryKey: conversationKeys.detail(sessionScope, accommodationId, channelId) }),
      queryClient.invalidateQueries({ queryKey: voiceSessionKeys.channel(sessionScope, accommodationId, channelId) }),
      queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
    ]);
  };
  return {
    open: mutationOptions({ mutationFn: actions.open, onSuccess: invalidate, retry: false }),
    close: mutationOptions({ mutationFn: actions.close, onSuccess: invalidate, retry: false }),
  };
}

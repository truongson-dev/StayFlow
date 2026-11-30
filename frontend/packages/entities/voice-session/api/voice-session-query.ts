import { queryOptions } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { createVoiceParticipantsApi } from './voice-session-api';
export const voiceSessionKeys = {
  channel: (scope: string, accommodationId: string, channelId: string) =>
    ['voice-session', scope, accommodationId, channelId] as const,
  participants: (scope: string, accommodationId: string, channelId: string) =>
    [...voiceSessionKeys.channel(scope, accommodationId, channelId), 'participants'] as const,
};
/** The mounted voice screen owns polling; background consumers do not start timers. */
export function voiceParticipantsQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  channelId: string,
) {
  return queryOptions({
    queryKey: voiceSessionKeys.participants(scope, accommodationId, channelId),
    staleTime: 0,
    queryFn: ({ signal }) => createVoiceParticipantsApi(client).participants(accommodationId, channelId, signal),
  });
}

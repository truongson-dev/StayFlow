import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { voiceSessionSchema, voiceParticipantsSchema, type VoiceHistoryInput } from '../model/voice-session';
export function voicePath(accommodationId: string, channelId: string) {
  return `/api/communication/accommodations/${encodeURIComponent(accommodationId)}/channels/${encodeURIComponent(channelId)}/voice`;
}
export function voiceSessionsPath(accommodationId: string, channelId: string) {
  return `${voicePath(accommodationId, channelId)}/sessions`;
}
export function createVoiceParticipantsApi(client: HttpClient) {
  return {
    async participants(accommodationId: string, channelId: string, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(`${voicePath(accommodationId, channelId)}/participants`, voiceParticipantsSchema, {
          signal,
        }),
      );
    },
  };
}
export function createVoiceHistoryApi(client: HttpClient) {
  return {
    async history(accommodationId: string, channelId: string, input: VoiceHistoryInput = {}, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(voiceSessionsPath(accommodationId, channelId), z.array(voiceSessionSchema), {
          query: { ...input },
          signal,
        }),
      );
    },
  };
}

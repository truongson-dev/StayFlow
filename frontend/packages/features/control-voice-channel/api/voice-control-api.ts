import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { voicePath } from '@repo/entities/voice-session';
export function createVoiceControlActions(client: HttpClient, accommodationId: string, channelId: string) {
  const command = async (action: 'open' | 'close') =>
    unwrapApiResult(await client.requestVoid(`${voicePath(accommodationId, channelId)}/${action}`, { method: 'POST' }));
  return { open: () => command('open'), close: () => command('close') };
}

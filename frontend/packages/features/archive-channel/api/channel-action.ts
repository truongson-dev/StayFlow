import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { channelSchema, conversationPath } from '@repo/entities/conversation';

export function archiveChannel(client: HttpClient, accommodationId: string, channelId: string) {
  return client
    .request(conversationPath(accommodationId, channelId) + '/archive', channelSchema, { method: 'POST' })
    .then(unwrapApiResult);
}

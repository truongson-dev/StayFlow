import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { channelSchema, conversationPath } from '@repo/entities/conversation';
import { createChannelSchema, type CreateChannelInput } from '../model/channel-input';

export function createChannel(client: HttpClient, accommodationId: string, input: CreateChannelInput) {
  return client
    .request(conversationPath(accommodationId), channelSchema, {
      method: 'POST',
      json: createChannelSchema.parse(input),
    })
    .then(unwrapApiResult);
}

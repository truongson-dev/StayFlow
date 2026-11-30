import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { channelSchema, conversationPath } from '@repo/entities/conversation';
import { updateChannelSchema, type UpdateChannelInput } from '../model/channel-input';

export function updateChannel(
  client: HttpClient,
  accommodationId: string,
  channelId: string,
  input: UpdateChannelInput,
) {
  return client
    .request(conversationPath(accommodationId, channelId), channelSchema, {
      method: 'PATCH',
      json: updateChannelSchema.parse(input),
    })
    .then(unwrapApiResult);
}

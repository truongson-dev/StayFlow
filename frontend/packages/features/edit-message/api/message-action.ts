import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { conversationPath, messageSchema } from '@repo/entities/conversation';
import { editMessageSchema, type EditMessageInput } from '../model/message-input';
export function editMessage(
  client: HttpClient,
  accommodationId: string,
  channelId: string,
  messageId: string,
  input: EditMessageInput,
) {
  return client
    .request(
      `${conversationPath(accommodationId, channelId)}/messages/${encodeURIComponent(messageId)}`,
      messageSchema,
      { method: 'PATCH', json: editMessageSchema.parse(input) },
    )
    .then(unwrapApiResult);
}

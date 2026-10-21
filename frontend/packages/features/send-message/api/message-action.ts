import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import type { MultipartPort, MultipartPart } from '@repo/shared/platform';
import { conversationPath, messageSchema, validateMessageFiles } from '@repo/entities/conversation';
import {
  sendTextMessageSchema,
  sendMediaMessageSchema,
  type SendTextMessageInput,
  type SendMediaMessageInput,
} from '../model/message-input';
export function createSendMessageActions(
  client: HttpClient,
  accommodationId: string,
  channelId: string,
  multipart: MultipartPort,
) {
  const path = `${conversationPath(accommodationId, channelId)}/messages`;
  return {
    async text(input: SendTextMessageInput, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(path, messageSchema, { method: 'POST', json: sendTextMessageSchema.parse(input), signal }),
      );
    },
    async media(input: SendMediaMessageInput, signal?: AbortSignal) {
      const message = sendMediaMessageSchema.parse(input);
      validateMessageFiles(input.files);
      const parts: MultipartPart[] = [
        { kind: 'json', name: 'message', value: message },
        ...input.files.map((file) => ({ kind: 'file' as const, name: 'files', file })),
      ];
      const body = await multipart.build(parts, signal);
      return unwrapApiResult(await client.request(path, messageSchema, { method: 'POST', body, signal }));
    },
  };
}

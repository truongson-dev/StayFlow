import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  channelPageSchema,
  channelSchema,
  messageSchema,
  type ChannelPageInput,
  type MessagePageInput,
} from '../model/conversation';

export function conversationPath(accommodationId: string, channelId?: string) {
  const base = `/api/communication/accommodations/${encodeURIComponent(accommodationId)}/channels`;
  return channelId === undefined ? base : `${base}/${encodeURIComponent(channelId)}`;
}
export function messageAttachmentPath(
  accommodationId: string,
  channelId: string,
  messageId: string,
  attachmentId: string,
) {
  return `${conversationPath(accommodationId, channelId)}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`;
}

export function createConversationApi(client: HttpClient) {
  return {
    async list(accommodationId: string, input: ChannelPageInput = {}, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(conversationPath(accommodationId), channelPageSchema, {
          query: { ...input },
          signal,
        }),
      );
    },
    async detail(accommodationId: string, channelId: string, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(conversationPath(accommodationId, channelId), channelSchema, { signal }),
      );
    },
    async downloadAttachment(
      accommodationId: string,
      channelId: string,
      messageId: string,
      attachmentId: string,
      signal?: AbortSignal,
    ) {
      return unwrapApiResult(
        await client.requestBlob(messageAttachmentPath(accommodationId, channelId, messageId, attachmentId), {
          signal,
        }),
      );
    },
    async messages(accommodationId: string, channelId: string, input: MessagePageInput = {}, signal?: AbortSignal) {
      return unwrapApiResult(
        await client.request(`${conversationPath(accommodationId, channelId)}/messages`, z.array(messageSchema), {
          query: { ...input },
          signal,
        }),
      );
    },
  };
}

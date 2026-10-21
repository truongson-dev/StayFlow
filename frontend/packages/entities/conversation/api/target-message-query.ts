import { queryOptions } from '@tanstack/react-query';
import { throwIfAborted } from '@repo/shared/lib';
import type { HttpClient } from '@repo/shared/api';
import { createConversationApi } from './conversation-api';
import { conversationKeys } from './conversation-query';
import type { Message } from '../model/conversation';

/** BE pages forward; stop as soon as the exact notification target is located. */
export function targetMessageQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  channelId: string,
  messageId: string,
) {
  return queryOptions({
    queryKey: [...conversationKeys.messages(sessionScope, accommodationId, channelId), 'target', messageId],
    queryFn: async ({ signal }): Promise<Message | null> => {
      if (!messageId.trim()) return null;
      const api = createConversationApi(client);
      const seen = new Set<string>();
      let afterId: string | undefined;
      for (;;) {
        throwIfAborted(signal);
        const page = await api.messages(accommodationId, channelId, { afterId, limit: 100 }, signal);
        const match = page.find((message) => message.id === messageId);
        if (match) return match;
        if (page.length < 100) return null;
        const next = page.at(-1)!.id;
        if (next === afterId || seen.has(next)) throw new Error('Message pagination did not advance');
        seen.add(next);
        afterId = next;
      }
    },
  });
}

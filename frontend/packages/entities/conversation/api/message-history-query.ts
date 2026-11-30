import { throwIfAborted } from '@repo/shared/lib';
import { queryOptions } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { createConversationApi } from './conversation-api';
import { conversationKeys } from './conversation-query';
import type { Message } from '../model/conversation';

export function messageHistoryQueryOptions(d: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  channelId: string;
}) {
  return queryOptions({
    queryKey: [...conversationKeys.messages(d.sessionScope, d.accommodationId, d.channelId), 'history'],
    queryFn: async ({ signal }) => {
      const api = createConversationApi(d.client);
      const result: Message[] = [];
      let afterId: string | undefined;
      for (;;) {
        throwIfAborted(signal);
        const page = await api.messages(d.accommodationId, d.channelId, { afterId, limit: 100 }, signal);
        result.push(...page);
        if (page.length < 100) return result;
        const next = page.at(-1)!.id;
        if (next === afterId) throw new Error('Message cursor did not advance');
        afterId = next;
      }
    },
  });
}

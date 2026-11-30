import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { ChannelPageInput, MessagePageInput, Message } from '../model/conversation';
import { createConversationApi } from './conversation-api';
import { readMessageWindow } from '../lib/message-window';

export const conversationKeys = {
  scope: (sessionScope: string, accommodationId: string) => ['conversation', sessionScope, accommodationId] as const,
  lists: (sessionScope: string, accommodationId: string) =>
    [...conversationKeys.scope(sessionScope, accommodationId), 'lists'] as const,
  feed: (scope: string, accommodationId: string, taskId?: string) =>
    [...conversationKeys.lists(scope, accommodationId), 'feed', taskId ?? null] as const,
  list: (sessionScope: string, accommodationId: string, input: ChannelPageInput = {}) =>
    [
      ...conversationKeys.lists(sessionScope, accommodationId),
      { afterId: input.afterId ?? null, limit: input.limit ?? 50, taskId: input.taskId ?? null },
    ] as const,
  detail: (sessionScope: string, accommodationId: string, channelId: string) =>
    [...conversationKeys.scope(sessionScope, accommodationId), 'channel', channelId] as const,
  messages: (sessionScope: string, accommodationId: string, channelId: string) =>
    [...conversationKeys.detail(sessionScope, accommodationId, channelId), 'messages'] as const,
  latestMessages: (scope: string, accommodationId: string, channelId: string) =>
    [...conversationKeys.messages(scope, accommodationId, channelId), 'latest'] as const,
  messagePage: (sessionScope: string, accommodationId: string, channelId: string, input: MessagePageInput = {}) =>
    [
      ...conversationKeys.messages(sessionScope, accommodationId, channelId),
      { afterId: input.afterId ?? null, limit: input.limit ?? 50 },
    ] as const,
};
export function channelFeedQueryOptions(client: HttpClient, scope: string, accommodationId: string, taskId?: string) {
  return infiniteQueryOptions({
    queryKey: conversationKeys.feed(scope, accommodationId, taskId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      createConversationApi(client).list(accommodationId, { afterId: pageParam, limit: 30, taskId }, signal),
    getNextPageParam: (page) => page.nextAfterId ?? undefined,
  });
}
export function latestMessagesQueryOptions(
  client: HttpClient,
  queryClient: QueryClient,
  scope: string,
  accommodationId: string,
  channelId: string,
) {
  const queryKey = conversationKeys.latestMessages(scope, accommodationId, channelId);
  return queryOptions({
    queryKey,
    queryFn: ({ signal }) => {
      const previous = queryClient.getQueryData<{ items: Message[]; startCursor?: string }>(queryKey);
      return readMessageWindow(
        (afterId) => createConversationApi(client).messages(accommodationId, channelId, { afterId, limit: 50 }, signal),
        50,
        previous?.startCursor,
      );
    },
  });
}
export function channelsQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: ChannelPageInput = {},
) {
  return queryOptions({
    queryKey: conversationKeys.list(sessionScope, accommodationId, input),
    queryFn: ({ signal }) => createConversationApi(client).list(accommodationId, input, signal),
  });
}
export function channelQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  channelId: string,
) {
  return queryOptions({
    queryKey: conversationKeys.detail(sessionScope, accommodationId, channelId),
    queryFn: ({ signal }) => createConversationApi(client).detail(accommodationId, channelId, signal),
  });
}
export function messagesQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  channelId: string,
  input: MessagePageInput = {},
) {
  return queryOptions({
    queryKey: conversationKeys.messagePage(sessionScope, accommodationId, channelId, input),
    queryFn: ({ signal }) => createConversationApi(client).messages(accommodationId, channelId, input, signal),
  });
}

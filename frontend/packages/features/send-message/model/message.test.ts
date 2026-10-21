import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  createConversationApi,
  conversationKeys,
  channelsQueryOptions,
  messagesQueryOptions,
} from '@repo/entities/conversation';
import { createSendMessageActions } from '../api/message-action';
import type { MultipartPort } from '@repo/shared/platform';
const multipart: MultipartPort = { build: async () => new FormData() };
import { sendMessageMutationOptions } from './message-mutations';

const message = {
  id: 'message-1',
  channelId: 'channel-1',
  senderStaffId: 'staff-1',
  senderReservationId: null,
  body: 'Done',
  clientMessageId: 'client-1',
  createdAt: '2026-09-08T12:00:00Z',
  updatedAt: '2026-09-08T12:00:00Z',
  attachments: [],
};
function fixture(payload: unknown = message, status = 200) {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(payload), { status }));
  return { fetcher, client: createHttpClient({ baseUrl: 'https://api.example.test', fetcher }) };
}

describe('communication contracts and behavior', () => {
  it('keeps the backend cursor even when a filtered channel page has no visible items', async () => {
    const { client, fetcher } = fixture({ items: [], nextAfterId: 'scanned-row' });
    const queryClient = new QueryClient();
    expect(
      await queryClient.fetchQuery(
        channelsQueryOptions(client, 'session-1', 'hotel-1', { taskId: 'task/1', limit: 10 }),
      ),
    ).toEqual({ items: [], nextAfterId: 'scanned-row' });
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('taskId=task%2F1');
    queryClient.clear();
  });
  it('reads messages as an array and passes cursor and cancellation to HTTP', async () => {
    const { client, fetcher } = fixture([message]);
    const queryClient = new QueryClient();
    expect(
      await queryClient.fetchQuery(messagesQueryOptions(client, 's', 'hotel-1', 'channel-1', { afterId: 'old' })),
    ).toEqual([message]);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('afterId=old');
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    queryClient.clear();
  });
  it('isolates cache scopes and normalizes omitted backend defaults', () => {
    expect(conversationKeys.list('s', 'h')).toEqual(conversationKeys.list('s', 'h', { limit: 50 }));
    expect(conversationKeys.messages('s', 'h', 'c')).not.toEqual(conversationKeys.messages('other', 'h', 'c'));
    expect(conversationKeys.messages('s', 'h', 'c')).not.toEqual(conversationKeys.messages('s', 'other', 'c'));
  });
  it('validates text before transport and preserves message idempotency key', async () => {
    const { client, fetcher } = fixture();
    const actions = createSendMessageActions(client, 'h', 'c', multipart);
    await expect(actions.text({ clientMessageId: 'client-1', body: '   ' })).rejects.toThrow();
    await expect(actions.text({ clientMessageId: 'client-1', body: 'x'.repeat(10001) })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    await actions.text({ clientMessageId: 'client-1', body: ' Done ' });
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ clientMessageId: 'client-1', body: 'Done' }));
  });
  it('invalidates all pages of just the affected channel after a successful mutation', async () => {
    const { client } = fixture();
    const queryClient = new QueryClient();
    const affected = conversationKeys.messagePage('s', 'h', 'c');
    const nextPage = conversationKeys.messagePage('s', 'h', 'c', { afterId: 'old' });
    const other = conversationKeys.messagePage('s', 'h', 'other');
    const channels = conversationKeys.list('s', 'h');
    for (const key of [affected, nextPage, other, channels]) queryClient.setQueryData(key, []);
    const options = sendMessageMutationOptions({
      multipart,
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      channelId: 'c',
    });
    await queryClient
      .getMutationCache()
      .build(queryClient, options.text)
      .execute({ clientMessageId: 'client-1', body: 'Done' });
    expect(queryClient.getQueryState(affected)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(nextPage)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(channels)?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('does not repopulate or invalidate a new session after an old pending send completes', async () => {
    let release: ((response: Response) => void) | undefined;
    const fetcher = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const client = createHttpClient({ baseUrl: 'https://api.example.test', fetcher });
    const queryClient = new QueryClient();
    const oldKey = conversationKeys.messagePage('old-session', 'h', 'c');
    queryClient.setQueryData(oldKey, []);
    const options = sendMessageMutationOptions({
      multipart,
      client,
      queryClient,
      sessionScope: 'old-session',
      accommodationId: 'h',
      channelId: 'c',
    });
    const pending = queryClient
      .getMutationCache()
      .build(queryClient, options.text)
      .execute({ clientMessageId: 'client-1', body: 'Done' });
    await vi.waitFor(() => expect(release).toBeDefined());
    queryClient.clear();
    const newKey = conversationKeys.messagePage('new-session', 'h', 'c');
    queryClient.setQueryData(newKey, []);
    release?.(new Response(JSON.stringify(message)));
    await pending;
    expect(queryClient.getQueryState(oldKey)).toBeUndefined();
    expect(queryClient.getQueryState(newKey)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(newKey)).toEqual([]);
    queryClient.clear();
  });
  it('rejects HTTP failures instead of returning successful server data', async () => {
    const { client } = fixture({ code: 'COMMUNICATION_FORBIDDEN', detail: 'Only sender can edit' }, 403);
    await expect(createConversationApi(client).messages('h', 'c')).rejects.toMatchObject({
      error: { status: 403, code: 'COMMUNICATION_FORBIDDEN' },
    });
  });
});

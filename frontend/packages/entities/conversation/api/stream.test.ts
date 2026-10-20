import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { ApiRequestError, type EventStreamClient, type SSEEvent } from '@repo/shared/api';
import { createConversationSubscription, createAgencyConversationSubscription } from './conversation-stream';
import { conversationKeys } from './conversation-query';
describe('channel SSE lifecycle', () => {
  it('accepts only named resync for its channel, and ignores late callbacks after stop', async () => {
    let event: ((e: SSEEvent) => void) | undefined;
    const client: EventStreamClient = {
      subscribe: async (_path, options) => {
        event = options.onEvent;
        await new Promise<void>((resolve) =>
          options.signal?.addEventListener('abort', () => resolve(), { once: true }),
        );
      },
    };
    const queryClient = new QueryClient();
    const key = conversationKeys.messagePage('old', 'h', 'c');
    const fresh = conversationKeys.messagePage('new', 'h', 'c');
    queryClient.setQueryData(key, []);
    queryClient.setQueryData(fresh, []);
    const onResync = vi.fn();
    const subscription = createConversationSubscription({
      client,
      queryClient,
      sessionScope: 'old',
      accommodationId: 'h',
      channelId: 'c',
      onResync,
    });
    const pending = subscription.start();
    event?.({ event: 'message', data: '{"channelId":"c"}' });
    event?.({ event: 'resync', data: '{"channelId":"other"}' });
    event?.({ event: 'resync', data: 'broken' });
    expect(onResync).not.toHaveBeenCalled();
    event?.({ event: 'resync', data: '{"channelId":"c"}' });
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(fresh)?.isInvalidated).toBe(false);
    subscription.stop();
    await pending;
    queryClient.removeQueries({ queryKey: key });
    event?.({ event: 'resync', data: '{"channelId":"c"}' });
    expect(onResync).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(key)).toBeUndefined();
    queryClient.clear();
  });
  it('reconnects clean EOF finitely, but stops on forbidden instead of looping', async () => {
    const subscribe = vi.fn<EventStreamClient['subscribe']>(async () => {});
    const queryClient = new QueryClient();
    await createConversationSubscription({
      client: { subscribe },
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      channelId: 'c',
      retryDelayMs: 0,
      maxReconnects: 2,
    }).start();
    expect(subscribe).toHaveBeenCalledTimes(3);
    subscribe.mockClear().mockRejectedValue(new ApiRequestError({ kind: 'http', status: 403, message: 'Forbidden' }));
    await createConversationSubscription({
      client: { subscribe },
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      channelId: 'c',
    }).start();
    expect(subscribe).toHaveBeenCalledTimes(1);
  });
});

it('Agency resync is scoped to its organization and session and stops after disposal', async () => {
  let emit: ((e: SSEEvent) => void) | undefined;
  const queryClient = new QueryClient();
  const key = ['agency-conversation', 'current'];
  queryClient.setQueryData(key, []);
  queryClient.setQueryData(['agency-conversation', 'other'], []);
  const sub = createAgencyConversationSubscription({
    sessionScope: 'current',
    organizationId: 'org',
    queryClient,
    client: {
      subscribe: async (path, options) => {
        expect(path).toBe('/api/communication/agency/stream');
        emit = options.onEvent;
        await new Promise<void>((resolve) =>
          options.signal?.addEventListener('abort', () => resolve(), { once: true }),
        );
      },
    },
  });
  const running = sub.start();
  emit?.({ event: 'resync', data: '{"channelId":"agency:foreign"}' });
  expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  emit?.({ event: 'resync', data: '{"channelId":"agency:org"}' });
  expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(['agency-conversation', 'other'])?.isInvalidated).toBe(false);
  sub.stop();
  await running;
  queryClient.setQueryData(key, []);
  emit?.({ event: 'resync', data: '{"channelId":"agency:org"}' });
  expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  queryClient.clear();
});

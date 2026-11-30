import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { ApiRequestError, type EventStreamClient, type SSEEvent } from '@repo/shared/api';
import { createAdminNotificationSubscription, createNotificationSubscription } from './api/notification-stream';
import { notificationKeys } from './api/notification-query';
import { adminNotificationKeys } from './api/admin-notification-query';
describe('recipient Notification SSE lifecycle', () => {
  it('accepts only named resync for its channel, and ignores late callbacks after stop', async () => {
    let event: ((e: SSEEvent) => void) | undefined;
    const client: EventStreamClient = {
      subscribe: async (path, options) => {
        expect(path).toBe('/api/notification/accommodations/h/stream');
        event = options.onEvent;
        await new Promise<void>((resolve) =>
          options.signal?.addEventListener('abort', () => resolve(), { once: true }),
        );
      },
    };
    const queryClient = new QueryClient();
    const key = notificationKeys.feed('old', 'h');
    const fresh = notificationKeys.feed('new', 'h');
    queryClient.setQueryData(key, []);
    queryClient.setQueryData(fresh, []);
    const onResync = vi.fn();
    const subscription = createNotificationSubscription({
      client,
      queryClient,
      sessionScope: 'old',
      accommodationId: 'h',
      recipientId: 'c',
      onResync,
    });
    const pending = subscription.start();
    event?.({ event: 'message', data: '{"staffId":"c"}' });
    event?.({ event: 'resync', data: '{"staffId":"other"}' });
    event?.({ event: 'resync', data: 'broken' });
    expect(onResync).not.toHaveBeenCalled();
    event?.({ event: 'resync', data: '{"staffId":"c"}' });
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(fresh)?.isInvalidated).toBe(false);
    subscription.stop();
    await pending;
    queryClient.removeQueries({ queryKey: key });
    event?.({ event: 'resync', data: '{"staffId":"c"}' });
    expect(onResync).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(key)).toBeUndefined();
    queryClient.clear();
  });
  it('reconnects clean EOF finitely, but stops on forbidden instead of looping', async () => {
    const subscribe = vi.fn<EventStreamClient['subscribe']>(async () => {});
    const queryClient = new QueryClient();
    await createNotificationSubscription({
      client: { subscribe },
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      recipientId: 'c',
      retryDelayMs: 0,
      maxReconnects: 2,
    }).start();
    expect(subscribe).toHaveBeenCalledTimes(3);
    subscribe.mockClear().mockRejectedValue(new ApiRequestError({ kind: 'http', status: 403, message: 'Forbidden' }));
    await createNotificationSubscription({
      client: { subscribe },
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      recipientId: 'c',
    }).start();
    expect(subscribe).toHaveBeenCalledTimes(1);
  });
  it('keeps the Admin inbox on its own stream and refreshes only for that Admin', async () => {
    let event: ((e: SSEEvent) => void) | undefined;
    const client: EventStreamClient = {
      subscribe: async (path, options) => {
        expect(path).toBe('/api/notification/admin/stream');
        event = options.onEvent;
        await new Promise<void>((resolve) =>
          options.signal?.addEventListener('abort', () => resolve(), { once: true }),
        );
      },
    };
    const queryClient = new QueryClient();
    const admin = adminNotificationKeys.unread('s');
    const hotel = notificationKeys.unread('s', 'h');
    queryClient.setQueryData(admin, {});
    queryClient.setQueryData(hotel, {});
    const onResync = vi.fn();
    const subscription = createAdminNotificationSubscription({
      client,
      queryClient,
      sessionScope: 's',
      recipientId: 'admin-1',
      onResync,
    });
    const pending = subscription.start();
    event?.({ event: 'resync', data: '{"adminId":"admin-2"}' });
    expect(onResync).not.toHaveBeenCalled();
    event?.({ event: 'resync', data: '{"adminId":"admin-1"}' });
    expect(onResync).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(admin)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(hotel)?.isInvalidated).toBe(false);
    subscription.stop();
    await pending;
    queryClient.clear();
  });
});

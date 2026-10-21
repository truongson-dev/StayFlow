import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  adminNotificationKeys,
  notificationKeys,
  PROCESS_MONITORING_EXCLUDED_KINDS,
} from '@repo/entities/notification';
import {
  markNotificationReadMutationOptions,
  markAllNotificationsReadMutationOptions,
  markAdminNotificationReadMutationOptions,
  markAllAdminNotificationsReadMutationOptions,
  markChannelNotificationsReadMutationOptions,
} from './index';
it('marks the encoded notification and invalidates only its session inbox and count', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  const keys = [
    notificationKeys.feed('s', 'h'),
    notificationKeys.unread('s', 'h'),
    notificationKeys.unread('other', 'h'),
  ];
  for (const key of keys) queryClient.setQueryData(key, {});
  await queryClient
    .getMutationCache()
    .build(
      queryClient,
      markNotificationReadMutationOptions({ client, queryClient, sessionScope: 's', accommodationId: 'h' }),
    )
    .execute('id/one');
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('/notifications/id%2Fone/read');
  expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST');
  expect(queryClient.getQueryState(keys[0]!)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(keys[1]!)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(keys[2]!)?.isInvalidated).toBe(false);
  queryClient.clear();
});
it('read-all validates the result and never retries a rejected ownership request', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ updated: 2 }));
  const queryClient = new QueryClient();
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const deps = { client, queryClient, sessionScope: 's', accommodationId: 'h' };
  expect(
    await queryClient
      .getMutationCache()
      .build(queryClient, markAllNotificationsReadMutationOptions(deps))
      .execute(undefined),
  ).toEqual({ updated: 2 });
  fetcher.mockResolvedValue(new Response('Forbidden', { status: 403 }));
  await expect(
    queryClient.getMutationCache().build(queryClient, markNotificationReadMutationOptions(deps)).execute('foreign'),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(2);
  queryClient.clear();
});
it('read-all leaves the kinds a client does not list unread, and sends no filter otherwise', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ updated: 1 }));
  const queryClient = new QueryClient();
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const deps = { client, queryClient, sessionScope: 's', accommodationId: 'h' };
  const cache = queryClient.getMutationCache();
  await cache.build(queryClient, markAllNotificationsReadMutationOptions(deps, ['GUEST_QR_READY'])).execute(undefined);
  await cache.build(queryClient, markAllNotificationsReadMutationOptions(deps)).execute(undefined);
  const [excluding, every] = fetcher.mock.calls.map(([url]) => new URL(String(url)));
  expect(excluding?.pathname).toBe('/api/notification/accommodations/h/notifications/read-all');
  expect(excluding?.searchParams.get('excludeKinds')).toBe('GUEST_QR_READY');
  expect(every?.searchParams.has('excludeKinds')).toBe(false);
  queryClient.clear();
});
it('reads the Admin inbox on its own path and leaves hotel inboxes cached', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/read-all') ? Response.json({ updated: 1 }) : new Response(null, { status: 204 }),
  );
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  const admin = adminNotificationKeys.unread('s');
  const hotel = notificationKeys.unread('s', 'h');
  queryClient.setQueryData(admin, {});
  queryClient.setQueryData(hotel, {});
  const deps = { client, queryClient, sessionScope: 's' };
  const cache = queryClient.getMutationCache();
  await cache.build(queryClient, markAdminNotificationReadMutationOptions(deps)).execute('id/one');
  await cache.build(queryClient, markAllAdminNotificationsReadMutationOptions(deps)).execute(undefined);
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
    '/api/notification/admin/notifications/id%2Fone/read',
    '/api/notification/admin/notifications/read-all',
  ]);
  expect(queryClient.getQueryState(admin)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(hotel)?.isInvalidated).toBe(false);
  queryClient.clear();
});
it('reads one channel without a body and refreshes the inbox only when something changed', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ updated: 2 }));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  const unread = notificationKeys.unread('s', 'h');
  queryClient.setQueryData(unread, {});
  const deps = { client, queryClient, sessionScope: 's', accommodationId: 'h' };
  const read = () =>
    queryClient
      .getMutationCache()
      .build(queryClient, markChannelNotificationsReadMutationOptions(deps))
      .execute('cn/1');
  expect(await read()).toEqual({ updated: 2 });
  expect(new URL(String(fetcher.mock.calls[0]?.[0])).pathname).toBe(
    '/api/notification/accommodations/h/notifications/channels/cn%2F1/read',
  );
  expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST');
  // Mobile's fetch turns an empty POST body into a stray byte, so the request carries none.
  expect(fetcher.mock.calls[0]?.[1]?.body ?? null).toBeNull();
  expect(queryClient.getQueryState(unread)?.isInvalidated).toBe(true);
  queryClient.setQueryData(unread, {});
  fetcher.mockResolvedValue(Response.json({ updated: 0 }));
  expect(await read()).toEqual({ updated: 0 });
  expect(queryClient.getQueryState(unread)?.isInvalidated).toBe(false);
  queryClient.clear();
});

it('read-all in process monitoring keeps staff operational notices for their own app', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ updated: 1 }));
  const queryClient = new QueryClient();
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  await queryClient
    .getMutationCache()
    .build(
      queryClient,
      markAllNotificationsReadMutationOptions(
        { client, queryClient, sessionScope: 'manager-session', accommodationId: 'hotel' },
        PROCESS_MONITORING_EXCLUDED_KINDS,
      ),
    )
    .execute(undefined);
  const kinds = new URL(String(fetcher.mock.calls[0]?.[0])).searchParams.get('excludeKinds')?.split(',') ?? [];
  expect(kinds).toContain('CHANNEL_MESSAGE');
  expect(kinds).toContain('TASK_ASSIGNED');
  expect(kinds).not.toContain('PROCESS_BOTTLENECK');
  queryClient.clear();
});

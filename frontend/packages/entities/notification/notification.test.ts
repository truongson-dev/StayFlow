import {
  EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
  MOBILE_EXCLUDED_NOTIFICATION_KINDS,
  OWNER_CONSOLE_EXCLUDED_KINDS,
  PROCESS_MONITORING_EXCLUDED_KINDS,
} from './index';
import { expect, it, vi } from 'vitest';
import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  notificationKindSchema,
  notificationPageSchema,
  notificationSchema,
  parseNotificationTarget,
  PHONE_ONLY_NOTIFICATION_KINDS,
} from './model/notification';
import {
  notificationFeedQueryOptions,
  notificationKeys,
  unreadNotificationCountQueryOptions,
} from './api/notification-query';
const item = {
  id: 'n',
  kind: 'CHANNEL_MESSAGE',
  requestId: null,
  channelId: 'c',
  messageId: 'm',
  title: 'Staff',
  body: 'Hello',
  createdAt: '2026-09-11T00:00:00Z',
  readAt: null,
  pushStatus: 'DONE',
};
it('validates source and read state independently from push result', () => {
  expect(notificationSchema.parse(item).readAt).toBeNull();
  expect(notificationSchema.safeParse({ ...item, requestId: 'fake-task' }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...item, channelId: null }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...item, kind: 'UNKNOWN' }).success).toBe(false);
  const bottleneck = { ...item, kind: 'PROCESS_BOTTLENECK', channelId: null, messageId: null, processId: 'p' };
  expect(notificationSchema.parse(bottleneck).processId).toBe('p');
  expect(notificationSchema.safeParse({ ...bottleneck, processId: null }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...bottleneck, requestId: 'task' }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...item, processId: 'p' }).success).toBe(false);
});
it('skips kinds added after this build but still rejects a malformed known kind', () => {
  const page = { items: [item, { ...item, id: 'later', kind: 'SOMETHING_NEW', channelId: null }], nextCursor: null };
  expect(notificationPageSchema.parse(page).items.map((entry) => entry.id)).toEqual(['n']);
  expect(notificationPageSchema.safeParse({ ...page, items: [{ ...item, channelId: null }] }).success).toBe(false);
  expect(notificationPageSchema.safeParse({ ...page, items: [{ id: 'no-kind' }] }).success).toBe(false);
});
it('parses only supported structured push destinations and preserves recipient identity', () => {
  expect(parseNotificationTarget({ ...item, accommodationId: 'h', notificationId: 'n', staffId: 's' })).toEqual({
    kind: 'channel',
    accommodationId: 'h',
    notificationId: 'n',
    recipientId: 's',
    channelId: 'c',
    messageId: 'm',
  });
  expect(parseNotificationTarget({ kind: 'TASK_ASSIGNED', accommodationId: 'h', requestId: 't' })?.kind).toBe('task');
  expect(parseNotificationTarget({ kind: 'TASK_RELEASED', accommodationId: 'h', requestId: 't' })?.kind).toBe('task');
  expect(
    parseNotificationTarget({ kind: 'WORK_SHIFT_ENDING', accommodationId: 'h', notificationId: 'n', staffId: 's' }),
  ).toEqual({ kind: 'shift', accommodationId: 'h', notificationId: 'n', recipientId: 's' });
  expect(parseNotificationTarget({ kind: 'WORK_SHIFT_ENDING', accommodationId: 'h', requestId: 't' })).toBeNull();
  expect(
    parseNotificationTarget({ kind: 'GUEST_QR_READY', accommodationId: 'h', notificationId: 'n', staffId: 's' }),
  ).toEqual({ kind: 'guest-qr', accommodationId: 'h', notificationId: 'n', recipientId: 's' });
  expect(parseNotificationTarget({ kind: 'GUEST_QR_READY', accommodationId: 'h', requestId: 't' })).toBeNull();
  expect(
    parseNotificationTarget({ kind: 'CHECKOUT_REQUESTED', accommodationId: 'h', notificationId: 'n', staffId: 's' }),
  ).toEqual({ kind: 'checkout', accommodationId: 'h', notificationId: 'n', recipientId: 's' });
  expect(parseNotificationTarget({ kind: 'CHECKOUT_REQUESTED', accommodationId: 'h', requestId: 't' })).toBeNull();
  expect(parseNotificationTarget({ kind: 'SOMETHING_NEW', accommodationId: 'h', requestId: 't' })).toBeNull();
  expect(
    parseNotificationTarget({ kind: 'PROCESS_BOTTLENECK', accommodationId: 'h', processId: 'p', ownerId: 'o' }),
  ).toEqual({ kind: 'process', accommodationId: 'h', notificationId: undefined, recipientId: 'o', processId: 'p' });
  expect(
    parseNotificationTarget({
      kind: 'PROCESS_BOTTLENECK',
      accommodationId: 'h',
      processId: 'p',
      ownerId: 'o',
      staffId: 's',
    }),
  ).toBeNull();
  expect(
    parseNotificationTarget({ kind: 'CHANNEL_MESSAGE', accommodationId: 'h', url: 'https://evil.test' }),
  ).toBeNull();
  expect(parseNotificationTarget({ ...item, accommodationId: '', staffId: 's' })).toBeNull();
});
it('leaves phone-only kinds out of a listing and a count on their own keys, and filters nothing by default', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) =>
    String(url).includes('/unread-count')
      ? Response.json({ count: 1 })
      : Response.json({ items: [], nextCursor: null }),
  );
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  expect(PHONE_ONLY_NOTIFICATION_KINDS).toEqual(['GUEST_QR_READY']);
  await queryClient.fetchInfiniteQuery(
    notificationFeedQueryOptions(client, 's', 'h', false, PHONE_ONLY_NOTIFICATION_KINDS),
  );
  await queryClient.fetchQuery(unreadNotificationCountQueryOptions(client, 's', 'h', PHONE_ONLY_NOTIFICATION_KINDS));
  await queryClient.fetchQuery(unreadNotificationCountQueryOptions(client, 's', 'h'));
  const urls = fetcher.mock.calls.map(([url]) => new URL(String(url)));
  expect(urls.map((url) => url.searchParams.get('excludeKinds'))).toEqual(['GUEST_QR_READY', 'GUEST_QR_READY', null]);
  expect(notificationKeys.unread('s', 'h', PHONE_ONLY_NOTIFICATION_KINDS)).not.toEqual(
    notificationKeys.unread('s', 'h'),
  );
  expect(notificationKeys.feed('s', 'h', true, PHONE_ONLY_NOTIFICATION_KINDS).slice(0, 5)).toEqual(
    notificationKeys.feed('s', 'h', true),
  );
  queryClient.clear();
});
it('paginates unread feed by encoded cursor without crossing session keys or cursor loops', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [item], nextCursor: 'cursor+/=' }));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  const observer = new InfiniteQueryObserver(queryClient, notificationFeedQueryOptions(client, 'old', 'hotel/x', true));
  await observer.refetch();
  await observer.fetchNextPage();
  const url = new URL(String(fetcher.mock.calls[1]?.[0]));
  expect(url.pathname).toContain('hotel%2Fx/notifications');
  expect(url.searchParams.get('cursor')).toBe('cursor+/=');
  expect(url.searchParams.get('unreadOnly')).toBe('true');
  expect(observer.getCurrentResult().hasNextPage).toBe(false);
  expect(queryClient.getQueryData(notificationKeys.feed('new', 'hotel/x', true))).toBeUndefined();
  queryClient.clear();
});

it('a process-monitoring inbox leaves task, channel and phone notices unread', () => {
  expect(PROCESS_MONITORING_EXCLUDED_KINDS).toContain('CHANNEL_MESSAGE');
  expect(PROCESS_MONITORING_EXCLUDED_KINDS).toContain('TASK_ASSIGNED');
  expect(PROCESS_MONITORING_EXCLUDED_KINDS).toContain('GUEST_QR_READY');
  expect(PROCESS_MONITORING_EXCLUDED_KINDS).not.toContain('PROCESS_BOTTLENECK');
  expect(PROCESS_MONITORING_EXCLUDED_KINDS).not.toContain('SUBSCRIPTION_EXPIRING');
});
it('an Owner ticket notice names only its ticket and never becomes a push destination', () => {
  const notice = {
    ...item,
    kind: 'SUPPORT_TICKET_REPLIED',
    channelId: null,
    messageId: null,
    ticketId: 'ticket-1',
    pushStatus: 'NOT_REQUESTED',
  };
  expect(notificationSchema.parse(notice).ticketId).toBe('ticket-1');
  expect(notificationSchema.parse({ ...notice, kind: 'SUPPORT_TICKET_STATUS_CHANGED' }).kind).toBe(
    'SUPPORT_TICKET_STATUS_CHANGED',
  );
  expect(notificationSchema.safeParse({ ...notice, ticketId: null }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...notice, processId: 'p' }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...notice, requestId: 'task' }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...item, ticketId: 'ticket-1' }).success).toBe(false);
  expect(
    notificationSchema.safeParse({
      ...item,
      kind: 'PROCESS_BOTTLENECK',
      channelId: null,
      messageId: null,
      ticketId: 't',
    }).success,
  ).toBe(false);
  expect(parseNotificationTarget({ ...notice, accommodationId: 'h', ownerId: 'o' })).toBeNull();
});
it("the Owner's Console bell lists bottlenecks and ticket notices while a process-monitoring inbox keeps tickets out", () => {
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).toContain('TASK_ASSIGNED');
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).toContain('CHANNEL_MESSAGE');
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).toContain('GUEST_QR_READY');
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).not.toContain('PROCESS_BOTTLENECK');
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).not.toContain('SUPPORT_TICKET_REPLIED');
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).not.toContain('SUPPORT_TICKET_STATUS_CHANGED');
  expect(PROCESS_MONITORING_EXCLUDED_KINDS).toContain('SUPPORT_TICKET_REPLIED');
  expect(PROCESS_MONITORING_EXCLUDED_KINDS).toContain('SUPPORT_TICKET_STATUS_CHANGED');
});
it("the Owner's Console bell also lists the plan expiry reminder, which names no process, ticket or task", () => {
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).not.toContain('SUBSCRIPTION_EXPIRING');
  const reminder = {
    ...item,
    kind: 'SUBSCRIPTION_EXPIRING',
    requestId: null,
    channelId: null,
    messageId: null,
    processId: null,
    ticketId: null,
  };
  expect(notificationSchema.safeParse(reminder).success).toBe(true);
  expect(notificationSchema.safeParse({ ...reminder, ticketId: 'ticket-1' }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...reminder, processId: 'p' }).success).toBe(false);
});
it("the Owner's Console bell lists the payable reminder and the Android app and Extension keep it in their staff inbox", () => {
  expect(OWNER_CONSOLE_EXCLUDED_KINDS).not.toContain('DEBT_DUE');
  expect(MOBILE_EXCLUDED_NOTIFICATION_KINDS).not.toContain('DEBT_DUE');
  expect(EXTENSION_EXCLUDED_NOTIFICATION_KINDS).not.toContain('DEBT_DUE');
  expect(
    parseNotificationTarget({ kind: 'DEBT_DUE', accommodationId: 'h', notificationId: 'n', staffId: 's' }),
  ).toEqual({ kind: 'debt', accommodationId: 'h', notificationId: 'n', recipientId: 's' });
  expect(parseNotificationTarget({ kind: 'DEBT_DUE', accommodationId: 'h', requestId: 't' })).toBeNull();
});
it('keeps the Owner ticket notices in the Console: the Android app and the Extension ask the server to leave them out', async () => {
  const tickets = ['SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED'];
  expect(MOBILE_EXCLUDED_NOTIFICATION_KINDS).toEqual(tickets);
  expect(EXTENSION_EXCLUDED_NOTIFICATION_KINDS).toEqual(['GUEST_QR_READY', ...tickets]);
  for (const excluded of [MOBILE_EXCLUDED_NOTIFICATION_KINDS, EXTENSION_EXCLUDED_NOTIFICATION_KINDS]) {
    expect(excluded).not.toContain('PROCESS_BOTTLENECK');
    expect(excluded.every((kind) => notificationKindSchema.safeParse(kind).success)).toBe(true);
  }
  const fetcher = vi.fn(async (url: RequestInfo | URL) =>
    String(url).includes('/unread-count')
      ? Response.json({ count: 0 })
      : Response.json({ items: [], nextCursor: null }),
  );
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  await queryClient.fetchInfiniteQuery(
    notificationFeedQueryOptions(client, 's', 'h', false, MOBILE_EXCLUDED_NOTIFICATION_KINDS),
  );
  await queryClient.fetchQuery(
    unreadNotificationCountQueryOptions(client, 's', 'h', EXTENSION_EXCLUDED_NOTIFICATION_KINDS),
  );
  const urls = fetcher.mock.calls.map(([url]) => new URL(String(url)));
  expect(urls.map((url) => url.searchParams.get('excludeKinds'))).toEqual([
    'SUPPORT_TICKET_REPLIED,SUPPORT_TICKET_STATUS_CHANGED',
    'GUEST_QR_READY,SUPPORT_TICKET_REPLIED,SUPPORT_TICKET_STATUS_CHANGED',
  ]);
  queryClient.clear();
});
it.each([
  'TASK_AVAILABLE',
  'TASK_REMINDER',
  'TASK_PROCESSING_REMINDER',
  'TASK_PROCESSING_OVERDUE',
  'TASK_ESCALATED',
  'TASK_ASSIGNED',
  'TASK_RESUMED',
  'TASK_RELEASED',
  'TASK_COMPLETED',
  'TASK_GUEST_MESSAGE',
] as const)('opens the task a %s notice names, for any recipient', (kind) => {
  // The dispatchers and managers the backend notifies get the same inbox row as the assignee.
  const row = { id: 'n', kind, requestId: 't', title: 'Công việc', body: 'Có việc', params: null };
  expect(parseNotificationTarget({ ...row, accommodationId: 'h', notificationId: 'n', staffId: 'manager' })).toEqual({
    kind: 'task',
    accommodationId: 'h',
    notificationId: 'n',
    recipientId: 'manager',
    requestId: 't',
  });
});

import { describe, expect, it } from 'vitest';
import type { Notification } from '@repo/entities/notification';
import { hasExtensionScreen, notificationRoute } from './notification-navigation';
const notification: Notification = {
  id: 'n',
  kind: 'CHANNEL_MESSAGE',
  requestId: null,
  channelId: 'channel',
  messageId: 'message',
  title: 'Sender',
  body: 'Preview',
  createdAt: '2026-09-11T00:00:00Z',
  readAt: null,
  pushStatus: 'PENDING',
};
describe('extension notification navigation', () => {
  it('preserves exact channel and message independent of task access', () => {
    expect(notificationRoute(notification, { task: false, channel: true, checkout: false })).toEqual({
      name: 'channel',
      id: 'channel',
      messageId: 'message',
    });
  });
  it('blocks revoked permissions and malformed channel sources', () => {
    expect(notificationRoute(notification, { task: true, channel: false, checkout: false })).toBeNull();
    expect(
      notificationRoute({ ...notification, messageId: null }, { task: true, channel: true, checkout: false }),
    ).toBeNull();
  });
  it('routes task notifications only with task access', () => {
    const task: Notification = {
      ...notification,
      kind: 'TASK_ASSIGNED',
      requestId: 'task',
      channelId: null,
      messageId: null,
    };
    expect(notificationRoute(task, { task: true, channel: false, checkout: false })).toEqual({
      name: 'task',
      id: 'task',
    });
    expect(notificationRoute(task, { task: false, channel: true, checkout: false })).toBeNull();
  });
  it('keeps a process bottleneck in the inbox because the extension has no process map', () => {
    const bottleneck: Notification = {
      ...notification,
      kind: 'PROCESS_BOTTLENECK',
      channelId: null,
      messageId: null,
      processId: 'process',
    };
    expect(notificationRoute(bottleneck, { task: true, channel: true, checkout: false })).toBeNull();
    expect(hasExtensionScreen(bottleneck)).toBe(false);
    expect(hasExtensionScreen(notification)).toBe(true);
  });
  it("keeps a payable reminder in the inbox: debts are settled in the Console's Công nợ", () => {
    const reminder: Notification = {
      ...notification,
      kind: 'DEBT_DUE',
      requestId: null,
      channelId: null,
      messageId: null,
      params: { stage: 'DUE_SOON', debtId: 'debt-1' },
    };
    expect(notificationRoute(reminder, { task: true, channel: true, checkout: true })).toBeNull();
    expect(hasExtensionScreen(reminder)).toBe(false);
  });
  it('leaves a guest QR hand-over to the mobile app: the desk receipt already shows that QR', () => {
    const handOver: Notification = {
      ...notification,
      kind: 'GUEST_QR_READY',
      channelId: null,
      messageId: null,
      params: { reservationId: 'stay-1', bookingId: 'b-1', roomCode: '101' },
    };
    expect(hasExtensionScreen(handOver)).toBe(false);
    expect(notificationRoute(handOver, { task: true, channel: true, checkout: true })).toBeNull();
  });
  it("leaves an Owner's ticket notices to the Console: the extension has no ticket screen", () => {
    for (const kind of ['SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED'] as const) {
      const ticketNotice: Notification = {
        ...notification,
        kind,
        channelId: null,
        messageId: null,
        ticketId: 'ticket-1',
      };
      expect(hasExtensionScreen(ticketNotice)).toBe(false);
      expect(notificationRoute(ticketNotice, { task: true, channel: true, checkout: true })).toBeNull();
    }
  });
  it('opens Dispatch for a checkout notice without an inspection task, never the checkout form', () => {
    const request: Notification = {
      ...notification,
      kind: 'CHECKOUT_REQUESTED',
      channelId: null,
      messageId: null,
      params: { bookingId: 'b-1', bookingRoomId: 'br-2' },
    };
    expect(notificationRoute(request, { task: true, channel: false, checkout: true })).toEqual({ name: 'dispatch' });
    expect(notificationRoute(request, { task: false, channel: false, checkout: true })).toBeNull();
    expect(notificationRoute(request, { task: true, channel: false, checkout: false })).toBeNull();
    expect(notificationRoute({ ...request, params: null }, { task: true, channel: false, checkout: true })).toBeNull();
    expect(hasExtensionScreen(request)).toBe(true);
  });
  it('opens the actual native stay with checkout permission alone and prefers it over the booking origin', () => {
    const request: Notification = {
      ...notification,
      kind: 'CHECKOUT_REQUESTED',
      channelId: null,
      messageId: null,
      params: { reservationId: 'real-stay', bookingId: 'commercial-origin' },
    };
    expect(notificationRoute(request, { task: false, channel: false, checkout: false, nativeCheckout: true })).toEqual({
      name: 'managed-checkout',
      id: 'real-stay',
    });
    expect(notificationRoute(request, { task: true, channel: true, checkout: true, nativeCheckout: false })).toBeNull();
  });
  it('opens a returned task like any task and leaves a shift-ending warning to the mobile app', () => {
    const released: Notification = {
      ...notification,
      kind: 'TASK_RELEASED',
      requestId: 'task',
      channelId: null,
      messageId: null,
    };
    expect(notificationRoute(released, { task: true, channel: false, checkout: false })).toEqual({
      name: 'task',
      id: 'task',
    });
    const ending: Notification = { ...notification, kind: 'WORK_SHIFT_ENDING', channelId: null, messageId: null };
    expect(notificationRoute(ending, { task: true, channel: true, checkout: true })).toBeNull();
    expect(hasExtensionScreen(ending)).toBe(false);
  });
});

import { EXTENSION_EXCLUDED_NOTIFICATION_KINDS, type Notification } from '@repo/entities/notification';

/**
 * The extension has no process map; a bottleneck is read here and opened on mobile or Console. A shift-ending
 * warning is answered in the mobile app, where held tasks are worked. A payable reminder is read here and settled in
 * the Console's Công nợ. Phone-only kinds (the guest QR hand-over) and
 * Console-only kinds (an Owner's ticket notices) never reach the extension: its inbox, badge, alerts and read-all leave
 * them out.
 */
export function hasExtensionScreen(notification: Notification) {
  return (
    notification.kind !== 'PROCESS_BOTTLENECK' &&
    notification.kind !== 'WORK_SHIFT_ENDING' &&
    notification.kind !== 'DEBT_DUE' &&
    !EXTENSION_EXCLUDED_NOTIFICATION_KINDS.includes(notification.kind)
  );
}

const param = (notification: Notification, name: string) => {
  const value = notification.params?.[name];
  return typeof value === 'string' && value ? value : null;
};

export function notificationRoute(
  notification: Notification,
  access: { task: boolean; channel: boolean; checkout: boolean; nativeCheckout?: boolean },
) {
  if (notification.kind === 'CHECKOUT_REQUESTED') {
    const reservationId = param(notification, 'reservationId');
    if (reservationId) return access.nativeCheckout ? { name: 'managed-checkout' as const, id: reservationId } : null;
    const bookingId = param(notification, 'bookingId');
    if (!access.task || !access.checkout || !bookingId) return null;
    // Checkout requests can have no inspection task. Open Dispatch; only an explicit request click resumes checkout.
    return { name: 'dispatch' as const };
  }
  if (notification.kind === 'CHANNEL_MESSAGE') {
    return access.channel && notification.channelId && notification.messageId
      ? { name: 'channel' as const, id: notification.channelId, messageId: notification.messageId }
      : null;
  }
  if (!hasExtensionScreen(notification)) return null;
  return access.task && notification.requestId ? { name: 'task' as const, id: notification.requestId } : null;
}

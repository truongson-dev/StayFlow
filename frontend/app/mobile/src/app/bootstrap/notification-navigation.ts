import { parseNotificationTarget, type NotificationTarget } from '@repo/entities/notification';

export function scopedNotificationTarget(
  data: unknown,
  accommodationId: string,
  recipientId: string,
): NotificationTarget | null {
  const target = parseNotificationTarget(data);
  if (
    !target ||
    target.accommodationId !== accommodationId ||
    (target.recipientId !== undefined && target.recipientId !== recipientId)
  )
    return null;
  return target;
}

/** Every async ownership check must still belong to the session that initiated it. */
export async function navigateNotification(
  target: NotificationTarget,
  options: {
    current(): boolean;
    markRead(id: string): Promise<unknown>;
    open(target: NotificationTarget): Promise<void>;
  },
) {
  if (!options.current()) return;
  // Legacy provider payloads without a notification record cannot prove recipient ownership.
  if (!target.notificationId) return;
  await options.markRead(target.notificationId);
  if (options.current()) await options.open(target);
}

import type { Notification } from '@repo/entities/notification';

/** Opening is a page transition: wait for read confirmation, then ignore a detached page. */
export async function selectNotification(
  notification: Notification,
  read: (id: string) => Promise<unknown>,
  isCurrent: () => boolean,
  open: (notification: Notification) => void,
) {
  if (!notification.readAt) await read(notification.id);
  if (isCurrent()) open(notification);
}

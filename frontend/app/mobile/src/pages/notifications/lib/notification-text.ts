import { describeNotification, type Notification } from '@repo/entities/notification';
import type { Message } from '@repo/shared/i18n';

/** Inbox title and body in the current language; backend and user text passes through unchanged. */
export function notificationText(
  item: Pick<Notification, 'kind' | 'params' | 'title' | 'body'>,
  message: (value: Message) => string,
) {
  const copy = describeNotification(item);
  const text = (value: typeof copy.title) => (typeof value === 'string' ? value : message(value));
  return { title: text(copy.title), body: text(copy.body) };
}

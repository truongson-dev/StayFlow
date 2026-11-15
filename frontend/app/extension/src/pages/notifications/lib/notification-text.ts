import { describeNotification, type Notification } from '@repo/entities/notification';
import { translateMessage } from '@/shared/lib';

/** Inbox title and body in the current language; backend and user text passes through unchanged. */
export function notificationText(item: Pick<Notification, 'kind' | 'params' | 'title' | 'body'>) {
  const copy = describeNotification(item);
  const text = (value: typeof copy.title) => (typeof value === 'string' ? value : translateMessage(value));
  return { title: text(copy.title), body: text(copy.body) };
}

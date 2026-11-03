import {
  describeAdminNotification,
  describeAgencyNotification,
  describeNotification,
  type AdminNotification,
  type AgencyNotification,
  type Notification,
  type NotificationCopy,
} from '@repo/entities/notification';
import type { Message } from '@repo/shared/i18n';

const resolve = (copy: NotificationCopy, message: (value: Message) => string) => {
  const text = (value: NotificationCopy['title']) => (typeof value === 'string' ? value : message(value));
  return { title: text(copy.title), body: text(copy.body) };
};

/** Inbox title and body in the current language; backend and user text passes through unchanged. */
export function notificationText(
  item: Pick<Notification, 'kind' | 'params' | 'title' | 'body'>,
  message: (value: Message) => string,
) {
  return resolve(describeNotification(item), message);
}

/** The Admin inbox counterpart of {@link notificationText}. */
export function adminNotificationText(
  item: Pick<AdminNotification, 'kind' | 'params' | 'title' | 'body'>,
  message: (value: Message) => string,
) {
  if (item.kind === 'SUBSCRIPTION_REQUEST_FORWARDED') {
    const { agencyName, propertyNames, planName, months } = item.params ?? {};
    if (
      typeof agencyName === 'string' &&
      agencyName.trim() &&
      typeof propertyNames === 'string' &&
      propertyNames.trim() &&
      typeof planName === 'string' &&
      planName.trim() &&
      typeof months === 'number' &&
      Number.isSafeInteger(months) &&
      months > 0
    ) {
      return resolve(
        {
          title: { key: '{0} đã chuyển yêu cầu gói StayFlow', values: [agencyName] },
          body: {
            key: '{0} · {1} · {2} tháng. Chờ ADMIN xét duyệt và kích hoạt.',
            values: [propertyNames, planName, months],
          },
        },
        message,
      );
    }
  }
  return resolve(describeAdminNotification(item), message);
}

/** The Agency inbox counterpart of {@link notificationText}. */
export function agencyNotificationText(
  item: Pick<AgencyNotification, 'kind' | 'params' | 'title' | 'body'>,
  message: (value: Message) => string,
) {
  return resolve(describeAgencyNotification(item), message);
}

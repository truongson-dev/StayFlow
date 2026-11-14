import { useState } from 'react';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import type { Notification } from '@repo/entities/notification';
import type { NotificationMutationDependencies } from '@repo/features/read-notification';
import { hasExtensionScreen, notificationRoute } from './notification-navigation';
import type { Route } from './operations-route';
import { useNotificationAlerts } from './use-notification-alerts';

type NotificationAccess = Parameters<typeof notificationRoute>[1];

/**
 * Opens a notification's screen, from a desktop alert or the inbox. One without a screen the person may open here
 * raises `notice` instead.
 */
export function useNotificationRouting({
  dependencies,
  staffId,
  access: grantedAccess,
  pending,
  push,
}: {
  dependencies: NotificationMutationDependencies;
  /** The Staff whose alerts open screens; null while the inbox is not admitted. */
  staffId: string | null;
  /** The granted access, before the duty narrows it. */
  access: MyAccess;
  /** A screen is saving; an alert then waits instead of navigating away. */
  pending: boolean;
  push: (next: Route) => void;
}) {
  const [notice, setNotice] = useState(false);
  const open = (notification: Notification, access: NotificationAccess) => {
    const target = notificationRoute(notification, access);
    if (target) {
      setNotice(false);
      push(target);
    } else setNotice(hasExtensionScreen(notification));
  };
  const alerts = useNotificationAlerts(dependencies, staffId, (notification) => {
    if (pending) return false;
    open(notification, {
      task: hasPermission(grantedAccess, 'task.task.read'),
      channel: hasPermission(grantedAccess, 'communication.channel.read'),
      checkout: hasPermission(grantedAccess, 'booking.booking.read'),
      nativeCheckout: hasPermission(grantedAccess, 'booking.stay.check_out'),
    });
    return true;
  });
  return { alerts, notice, open };
}

import type { QueryClient } from '@tanstack/react-query';
import { createStreamOwner, reconnectLimit, runReconnectingStream, type EventStreamClient } from '@repo/shared/api';
import { z } from 'zod';
import { notificationStreamPath } from './notification-api';
import { notificationKeys } from './notification-query';
import { adminNotificationStreamPath } from './admin-notification-api';
import { adminNotificationKeys } from './admin-notification-query';
import { agencyNotificationStreamPath } from './agency-notification-api';
import { agencyNotificationKeys } from './agency-notification-query';

/** The stream names its inbox owner as `staffId`, `ownerId` or, for the console inboxes, `adminId` or `agencyId`. */
const resyncSchema = z.object({
  staffId: z.string().optional(),
  ownerId: z.string().optional(),
  adminId: z.string().optional(),
  agencyId: z.string().optional(),
});
export interface NotificationSubscriptionDependencies {
  client: EventStreamClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  /** The signed-in staff, Owner, Admin or Agency whose inbox this is. */
  recipientId: string;
  /** App may reconcile platform notification state. */
  onResync?: () => void;
  onError?: (error: unknown) => void;
  maxReconnects?: number;
  retryDelayMs?: number;
}
export type AdminNotificationSubscriptionDependencies = Omit<NotificationSubscriptionDependencies, 'accommodationId'>;

/** App owns stop/recreate on token or session changes. Never stores/replays business events. */
export function createNotificationSubscription(deps: NotificationSubscriptionDependencies) {
  return subscribeResync(
    deps,
    notificationStreamPath(deps.accommodationId),
    notificationKeys.scope(deps.sessionScope, deps.accommodationId),
  );
}

/** The Admin console inbox stream; same lifecycle as the hotel one, without an accommodation. */
export function createAdminNotificationSubscription(deps: AdminNotificationSubscriptionDependencies) {
  return subscribeResync(deps, adminNotificationStreamPath, adminNotificationKeys.scope(deps.sessionScope));
}

/** The Agency console inbox stream; same lifecycle as the Admin one. */
export function createAgencyNotificationSubscription(deps: AdminNotificationSubscriptionDependencies) {
  return subscribeResync(deps, agencyNotificationStreamPath, agencyNotificationKeys.scope(deps.sessionScope));
}

function subscribeResync(deps: AdminNotificationSubscriptionDependencies, path: string, inboxKey: readonly unknown[]) {
  const { client, queryClient, recipientId } = deps;
  return createStreamOwner(({ signal, current }) =>
    runReconnectingStream({
      signal,
      current,
      reconnects: reconnectLimit(deps.maxReconnects, Infinity),
      retryDelayMs: deps.retryDelayMs,
      onError: deps.onError,
      connect: () =>
        client.subscribe(path, {
          signal,
          onEvent(event) {
            if (!current() || event.event !== 'resync') return;
            let data: unknown;
            try {
              data = JSON.parse(event.data);
            } catch {
              return;
            }
            const parsed = resyncSchema.safeParse(data);
            if (
              !parsed.success ||
              (parsed.data.staffId ?? parsed.data.ownerId ?? parsed.data.adminId ?? parsed.data.agencyId) !==
                recipientId
            )
              return;
            // Inbox and unread count share this session-scoped prefix.
            void queryClient.invalidateQueries({ queryKey: inboxKey });
            deps.onResync?.();
          },
        }),
    }),
  );
}

import type { ReactElement } from 'react';
import type { Identity } from '@repo/entities/session';
import { AdminNotificationCenter, AgencyNotificationCenter, NotificationCenter } from '@/widgets/notification-center';
import { adminNotificationRoute } from '../config/admin-notification-route';
import { agencyNotificationRoute } from '../config/agency-notification-route';
import { debtPath } from '../config/finance-navigation';
import type { ConsoleRuntime } from '../providers/runtime';
import type { WorkspaceAccess } from './use-workspace-access';

/**
 * The header inbox of the persona, with each notification routed to its screen: a hotel administrator's hotel inbox,
 * the Admin or the Agency inbox. Undefined leaves the shell's own placeholder.
 */
export function workspaceNotifications({
  runtime,
  sessionScope,
  identity,
  hotelAdministrator,
  accommodation,
  navigate,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  identity: Identity;
  hotelAdministrator: boolean;
  accommodation: WorkspaceAccess['accommodation'];
  navigate: (path: string) => void;
}): ReactElement | undefined {
  return hotelAdministrator && accommodation ? (
    <NotificationCenter
      key={accommodation.id}
      client={runtime.client}
      streamClient={runtime.streamClient}
      sessionScope={sessionScope}
      accommodationId={accommodation.id}
      recipientId={identity.id}
      onOpenProcess={(processId) => navigate(`/owner/workflow/${encodeURIComponent(processId)}`)}
      onOpenTicket={(ticketId) =>
        navigate(`/owner/tickets/${encodeURIComponent(accommodation.id)}/${encodeURIComponent(ticketId)}`)
      }
      onOpenDebt={(debtId) => navigate(debtPath(debtId, accommodation.id))}
    />
  ) : identity.type === 'ADMIN' ? (
    <AdminNotificationCenter
      client={runtime.client}
      streamClient={runtime.streamClient}
      sessionScope={sessionScope}
      recipientId={identity.id}
      onOpenItem={(item) => navigate(adminNotificationRoute(item))}
    />
  ) : identity.type === 'AGENCY' ? (
    <AgencyNotificationCenter
      client={runtime.client}
      streamClient={runtime.streamClient}
      sessionScope={sessionScope}
      recipientId={identity.id}
      onOpenItem={(item) => navigate(agencyNotificationRoute(item))}
    />
  ) : undefined;
}

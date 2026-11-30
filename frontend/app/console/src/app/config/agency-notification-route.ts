import type { AgencyNotification } from '@repo/entities/notification';

const segment = encodeURIComponent;

/** Where an Agency inbox item opens: the ticket thread, the trial request pool, the client list or the plan page. */
export function agencyNotificationRoute(item: Pick<AgencyNotification, 'kind' | 'targetId' | 'accommodationId'>) {
  switch (item.kind) {
    case 'SUPPORT_TICKET_OPENED':
    case 'SUPPORT_TICKET_TRANSFERRED':
    case 'SUPPORT_TICKET_REPLIED':
    case 'SUPPORT_TICKET_STATUS_CHANGED':
      if (!item.targetId) return '/provider/tickets';
      return item.accommodationId
        ? `/provider/tickets/${segment(item.accommodationId)}/${segment(item.targetId)}`
        : `/provider/tickets/agency/${segment(item.targetId)}`;
    case 'TRIAL_REQUEST_SUBMITTED':
    case 'TRIAL_REQUEST_RELEASED':
      return '/provider/trial-requests';
    case 'AGENCY_CLIENTS_TRANSFERRED':
      return '/provider/clients';
    case 'SUBSCRIPTION_REQUEST_SUBMITTED':
      return `/provider/subscriptions?tab=requests${item.targetId ? `&requestId=${segment(item.targetId)}` : ''}`;
    case 'SUBSCRIPTION_EXPIRING':
      return '/provider/subscriptions';
  }
}

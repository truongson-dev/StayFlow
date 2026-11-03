import type { AdminNotification } from '@repo/entities/notification';

const segment = encodeURIComponent;

/** Opens the subscription request or Support ticket announced by an Admin inbox item. */
export function adminNotificationRoute(
  item: Pick<AdminNotification, 'kind' | 'ticketId' | 'accommodationId' | 'subscriptionRequestId'>,
) {
  if (item.kind === 'SUBSCRIPTION_REQUEST_FORWARDED') {
    return `/admin/subscriptions?tab=requests${item.subscriptionRequestId ? `&requestId=${segment(item.subscriptionRequestId)}` : ''}`;
  }
  if (!item.ticketId) return '/admin/tickets';
  return item.accommodationId
    ? `/admin/tickets/${segment(item.accommodationId)}/${segment(item.ticketId)}`
    : `/admin/tickets/agency/${segment(item.ticketId)}`;
}

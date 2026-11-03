import { expect, it } from 'vitest';
import { adminNotificationRoute } from './admin-notification-route';

it('opens a hotel ticket under its hotel and an Agency own ticket under agency', () => {
  expect(adminNotificationRoute({ kind: 'SUPPORT_TICKET_OPENED', ticketId: 't 1', accommodationId: 'h-1' })).toBe(
    '/admin/tickets/h-1/t%201',
  );
  expect(adminNotificationRoute({ kind: 'SUPPORT_TICKET_OPENED', ticketId: 't-2', accommodationId: null })).toBe(
    '/admin/tickets/agency/t-2',
  );
  expect(adminNotificationRoute({ kind: 'SUPPORT_TICKET_OPENED', ticketId: 't-3' })).toBe('/admin/tickets/agency/t-3');
});

it('opens the exact forwarded subscription request with an encoded id', () => {
  expect(
    adminNotificationRoute({ kind: 'SUBSCRIPTION_REQUEST_FORWARDED', ticketId: null, subscriptionRequestId: 'r /&?' }),
  ).toBe('/admin/subscriptions?tab=requests&requestId=r%20%2F%26%3F');
  expect(adminNotificationRoute({ kind: 'SUBSCRIPTION_REQUEST_FORWARDED', ticketId: null })).toBe(
    '/admin/subscriptions?tab=requests',
  );
});

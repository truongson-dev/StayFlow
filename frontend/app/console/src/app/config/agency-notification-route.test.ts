import { expect, it } from 'vitest';
import { agencyNotificationRoute } from './agency-notification-route';

it('opens a hotel ticket under its hotel and an own ticket under agency', () => {
  expect(agencyNotificationRoute({ kind: 'SUPPORT_TICKET_OPENED', targetId: 't 1', accommodationId: 'h-1' })).toBe(
    '/provider/tickets/h-1/t%201',
  );
  expect(agencyNotificationRoute({ kind: 'SUPPORT_TICKET_REPLIED', targetId: 't-2', accommodationId: null })).toBe(
    '/provider/tickets/agency/t-2',
  );
});

it('opens trial requests and transferred hotels on their lists', () => {
  expect(agencyNotificationRoute({ kind: 'TRIAL_REQUEST_RELEASED', targetId: 'r-1', accommodationId: null })).toBe(
    '/provider/trial-requests',
  );
  expect(agencyNotificationRoute({ kind: 'AGENCY_CLIENTS_TRANSFERRED', targetId: null, accommodationId: null })).toBe(
    '/provider/clients',
  );
});
it('opens a plan reminder on the plan page', () => {
  expect(agencyNotificationRoute({ kind: 'SUBSCRIPTION_EXPIRING', targetId: 'h-1', accommodationId: 'h-1' })).toBe(
    '/provider/subscriptions',
  );
});

it('opens a plan request directly on the review tab with an encoded target', () => {
  expect(
    agencyNotificationRoute({ kind: 'SUBSCRIPTION_REQUEST_SUBMITTED', targetId: 'request a&b', accommodationId: null }),
  ).toBe('/provider/subscriptions?tab=requests&requestId=request%20a%26b');
  expect(
    agencyNotificationRoute({ kind: 'SUBSCRIPTION_REQUEST_SUBMITTED', targetId: null, accommodationId: null }),
  ).toBe('/provider/subscriptions?tab=requests');
});

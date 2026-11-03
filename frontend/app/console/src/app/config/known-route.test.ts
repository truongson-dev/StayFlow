import { expect, it } from 'vitest';
import { isKnownConsolePath } from './known-route';
import { hotelNavigation, navigationFor } from './navigation';

it('recognizes every menu section independently of the viewer permissions', () => {
  const permissions = hotelNavigation.flatMap((item) =>
    typeof item.permission === 'string' ? [item.permission] : [...item.permission],
  );
  const hotel = { permissions, native: true, roleCodes: ['manager'] };
  for (const type of ['ADMIN', 'AGENCY', 'OWNER', 'STAFF'])
    for (const item of navigationFor(type, undefined, hotel)) {
      expect(isKnownConsolePath(item.path), item.path).toBe(true);
    }
});
it.each([
  '/owner/rooms/resolve/101',
  '/owner/workflow/process',
  '/owner/tickets/hotel/ticket',
  '/owner/tickets/inbox/hotel/ticket',
  '/provider/clients/create',
  '/admin/permissions/agency%3Aid',
  '/hotel/bookings/id',
  '/hotel/reports/closing',
  '/hotel/analytics',
  '/hotel/finance/debts',
  '/hotel/finance/debts/debt%2F1',
  '/hotel/finance/cash-shifts/shift',
  '/',
  '/login',
])('recognizes %s even without grants', (path) => expect(isKnownConsolePath(path)).toBe(true));
it.each([
  '/missing',
  '/owner/nope',
  '/owner/rooms/missing',
  '/hotel/dashboard/missing',
  '/hotel/analytics/missing',
  '/hotel/finance/nope',
  '/hotel/finance/cash-book/id',
  '/hotel/finance/debts/id/nope',
  '/hotel/bookings/id/nope',
  '/provider/subscriptions/nope',
])('shows 404 for %s', (path) => expect(isKnownConsolePath(path)).toBe(false));

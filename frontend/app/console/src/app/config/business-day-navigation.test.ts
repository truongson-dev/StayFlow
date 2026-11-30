import { expect, it } from 'vitest';
import { businessDayIssueDestination, bookingIdFromPath, roomSearchFromPath } from './business-day-navigation';

it('opens the specific booking and preserves opaque identifiers through the route', () => {
  const path = businessDayIssueDestination(
    { kind: 'departures', referenceId: 'booking/a', label: 'BK26' },
    (p) => p === 'booking.booking.read',
    false,
  );
  expect(path).toBe('/hotel/bookings/booking%2Fa');
  expect(bookingIdFromPath(path!)).toBe('booking/a');
  expect(bookingIdFromPath('/hotel/bookings')).toBeUndefined();
});
it('requires room access and Owner navigation for room discrepancies', () => {
  const issue = { kind: 'roomOccupancy' as const, referenceId: 'room', label: 'A/101' };
  expect(businessDayIssueDestination(issue, () => true, false)).toBeUndefined();
  expect(businessDayIssueDestination(issue, () => false, true)).toBeUndefined();
  const path = businessDayIssueDestination(issue, (p) => p === 'property.room.read', true);
  expect(roomSearchFromPath(path!)).toBe('A/101');
});
it('opens cash shifts only when readable and rejects malformed encoded routes without crashing', () => {
  const issue = { kind: 'cashShift' as const, referenceId: 'shift', label: '2026-10-10' };
  expect(businessDayIssueDestination(issue, () => false, false)).toBeUndefined();
  expect(businessDayIssueDestination(issue, (p) => p === 'finance.cash_shift.read', false)).toBe(
    '/hotel/finance/cash-shifts',
  );
  expect(roomSearchFromPath('/owner/rooms/resolve/%xx')).toBeUndefined();
  expect(bookingIdFromPath('/hotel/bookings/%xx')).toBeUndefined();
});

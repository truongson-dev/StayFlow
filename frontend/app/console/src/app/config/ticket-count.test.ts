import { expect, it } from 'vitest';
import { ticketCountScope } from './ticket-count';

it('counts what each viewer handles or owns and nothing for viewers it does not fit', () => {
  expect(ticketCountScope('ADMIN', undefined, [])).toEqual({
    path: '/admin/tickets',
    filter: { handlingParty: 'ADMIN' },
  });
  expect(ticketCountScope('AGENCY', undefined, ['admin.ticket.read'])).toEqual({
    path: '/provider/tickets',
    filter: { handlingParty: 'AGENCY' },
  });
  expect(ticketCountScope('OWNER', 'hotel-1', [])).toEqual({
    path: '/owner/tickets',
    filter: { accommodationId: 'hotel-1' },
  });
});

it('shows no count before the Agency grant or the Owner hotel is known, or to staff', () => {
  expect(ticketCountScope('AGENCY', undefined, [])).toBeNull();
  expect(ticketCountScope('AGENCY', undefined, ['admin.client.read'])).toBeNull();
  expect(ticketCountScope('OWNER', undefined, [])).toBeNull();
  expect(ticketCountScope('STAFF', 'hotel-1', ['admin.ticket.read'])).toBeNull();
});

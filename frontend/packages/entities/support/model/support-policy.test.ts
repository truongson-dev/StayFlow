import { expect, it } from 'vitest';
import { canReplyToTicket } from './support-policy';

it('keeps hotel participants and the current handler eligible, but excludes the former handler', () => {
  expect(canReplyToTicket({ handlingParty: 'AGENCY', senderType: 'STAFF' }, 'OWNER')).toBe(true);
  expect(canReplyToTicket({ handlingParty: 'ADMIN', senderType: 'OWNER' }, 'STAFF')).toBe(true);
  expect(canReplyToTicket({ handlingParty: 'AGENCY', senderType: 'OWNER' }, 'AGENCY', ['admin.ticket.reply'])).toBe(
    true,
  );
  expect(canReplyToTicket({ handlingParty: 'ADMIN', senderType: 'OWNER' }, 'AGENCY', ['admin.ticket.reply'])).toBe(
    false,
  );
  expect(canReplyToTicket({ handlingParty: 'ADMIN', senderType: 'OWNER' }, 'ADMIN', [])).toBe(false);
  expect(canReplyToTicket({ handlingParty: 'ADMIN', senderType: 'OWNER' }, 'ADMIN', ['admin.ticket.reply'])).toBe(true);
});

it('lets an Agency follow up on its own ticket without a ticket grant, while Admin still needs one', () => {
  const own = { handlingParty: 'ADMIN', senderType: 'AGENCY' } as const;
  expect(canReplyToTicket(own, 'AGENCY', [])).toBe(true);
  expect(canReplyToTicket(own, 'ADMIN', [])).toBe(false);
  expect(canReplyToTicket(own, 'ADMIN', ['admin.ticket.reply'])).toBe(true);
});

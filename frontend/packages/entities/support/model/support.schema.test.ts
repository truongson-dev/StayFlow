import { describe, expect, it } from 'vitest';
import { ticketSchema } from './support.schema';

const ticket = {
  id: 'ticket',
  code: 'TK26-0001',
  accommodationId: 'hotel',
  agencyId: null,
  senderType: 'STAFF',
  senderId: 'sender',
  category: 'USAGE',
  content: 'Help',
  status: 'OPEN',
  handlingParty: 'AGENCY',
  createdAt: '2026-10-19T00:00:00Z',
  updatedAt: '2026-10-19T00:00:00Z',
};

describe('ticket sender contact compatibility', () => {
  it('accepts old responses without contact fields', () => {
    expect(ticketSchema.parse(ticket).senderEmail).toBeUndefined();
  });
  it('accepts missing profiles without inventing a contact', () => {
    const value = ticketSchema.parse({ ...ticket, senderName: null, senderEmail: null, senderPhone: null });
    expect(value.senderEmail).toBeNull();
    expect(value.senderPhone).toBeNull();
  });
  it('retains current sender contact fields from the API', () => {
    const contact = { senderName: 'Requester', senderEmail: 'requester@example.test', senderPhone: '0901234567' };
    expect(ticketSchema.parse({ ...ticket, ...contact })).toMatchObject(contact);
  });
});

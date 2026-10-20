import { describe, expect, it } from 'vitest';
import { ticketSchema } from '../model/support.schema';
import { matchesTicketSearch } from './ticket-search';

const ticket = ticketSchema.parse({
  id: 'ticket',
  code: 'TK26-0001',
  accommodationId: 'hotel',
  agencyId: null,
  senderType: 'STAFF',
  senderId: 'staff',
  senderName: 'Đặng Phương Anh',
  senderEmail: 'anh@example.test',
  senderPhone: '0901 234 567',
  category: 'USAGE',
  content: 'Hướng dẫn sử dụng',
  status: 'OPEN',
  handlingParty: 'AGENCY',
  createdAt: '2026-10-19T00:00:00Z',
  updatedAt: '2026-10-19T00:00:00Z',
});

describe('ticket search', () => {
  it.each([' dang phuong ', 'PHƯƠNG ANH', 'ANH@EXAMPLE.TEST', '0901234567', '0901-234-567'])(
    'finds the original sender by %s',
    (query) => expect(matchesTicketSearch(ticket, query, 'SENDER')).toBe(true),
  );
  it('keeps sender and content scopes separate', () => {
    expect(matchesTicketSearch(ticket, 'huong dan', 'TICKET')).toBe(true);
    expect(matchesTicketSearch(ticket, 'huong dan', 'SENDER')).toBe(false);
    expect(matchesTicketSearch(ticket, 'anh@example.test', 'TICKET')).toBe(false);
    expect(matchesTicketSearch(ticket, 'TK26-0001', 'ALL')).toBe(true);
    expect(matchesTicketSearch(ticket, 'khach san', 'ALL', 'Khách sạn')).toBe(true);
    expect(matchesTicketSearch(ticket, 'khach san', 'SENDER', 'Khách sạn')).toBe(false);
  });
  it('supports old tickets without contacts and an empty query', () => {
    const old = { ...ticket, senderName: null, senderEmail: undefined, senderPhone: null };
    expect(matchesTicketSearch(old, 'anh@example.test', 'ALL')).toBe(false);
    expect(matchesTicketSearch(old, ' ', 'SENDER')).toBe(true);
    expect(matchesTicketSearch(old, '+', 'SENDER')).toBe(false);
  });
});

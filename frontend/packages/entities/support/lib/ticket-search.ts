import type { SupportTicket } from '../model/support.schema';

export type TicketSearchScope = 'ALL' | 'TICKET' | 'SENDER';

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

/** Search the complete authorized collection before UI pagination; never substitute the hotel owner for the sender. */
export function matchesTicketSearch(
  ticket: SupportTicket,
  query: string,
  scope: TicketSearchScope,
  sourceName = '',
): boolean {
  const needle = normalize(query);
  if (!needle) return true;
  const content = [ticket.code, ticket.content];
  const sender = [ticket.senderName, ticket.senderEmail, ticket.senderPhone];
  const fields = scope === 'TICKET' ? content : scope === 'SENDER' ? sender : [...content, ...sender, sourceName];
  if (fields.some((value) => normalize(value ?? '').includes(needle))) return true;
  // Phone formatting must not change which requester is found.
  if (scope !== 'TICKET' && /^[+\d\s().-]+$/.test(query.trim())) {
    const digits = query.replace(/\D/g, '');
    return digits.length > 0 && (ticket.senderPhone ?? '').replace(/\D/g, '').includes(digits);
  }
  return false;
}

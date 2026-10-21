import type { SupportTicket } from './support.schema';

/**
 * Presentation eligibility only; the server rechecks access on every reply. The side that raised the ticket
 * (hotel members, or the Agency on its own ticket) needs no grant; the handler needs `admin.ticket.reply`.
 */
export function canReplyToTicket(
  ticket: Pick<SupportTicket, 'handlingParty' | 'senderType'>,
  actorType: string,
  permissionCodes?: readonly string[],
): boolean {
  if (actorType === 'OWNER' || actorType === 'STAFF' || ticket.senderType === actorType) return true;
  return (!permissionCodes || permissionCodes.includes('admin.ticket.reply')) && ticket.handlingParty === actorType;
}

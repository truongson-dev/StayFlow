import type { HandlingParty } from '@repo/entities/support';

/** Whose unfinished tickets the sidebar "Ticket hỗ trợ" entry counts, and the menu path it belongs to. */
export interface TicketCountScope {
  path: string;
  filter: { handlingParty?: HandlingParty; accommodationId?: string };
}

/**
 * Admin counts the tickets Admin handles, an Agency those it handles (it needs the ticket grant to list them) and the
 * Owner every ticket of the selected hotel. Everyone else, and a viewer whose hotel or grants are not known yet, sees
 * no count.
 */
export function ticketCountScope(
  type: string,
  hotelId: string | undefined,
  permissionCodes: readonly string[],
): TicketCountScope | null {
  if (type === 'ADMIN') return { path: '/admin/tickets', filter: { handlingParty: 'ADMIN' } };
  if (type === 'AGENCY' && permissionCodes.includes('admin.ticket.read')) {
    return { path: '/provider/tickets', filter: { handlingParty: 'AGENCY' } };
  }
  if (type === 'OWNER' && hotelId) return { path: '/owner/tickets', filter: { accommodationId: hotelId } };
  return null;
}

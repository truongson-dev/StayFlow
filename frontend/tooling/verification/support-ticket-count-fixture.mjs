/** The Console sidebar polls this for the number beside "Ticket hỗ trợ". */
export const OPEN_TICKET_COUNT_PATH = '/api/support/tickets/open-count';

/**
 * Answers the sidebar count like the real endpoint: the tickets that are not COMPLETED, narrowed by the optional
 * `handlingParty` and `accommodationId` the persona sends (Admin, Agency and Owner each send their own). A fixture
 * that lists no tickets passes none, so its count is 0.
 */
export function openTicketCountFixture(url, tickets = []) {
  const handlingParty = url.searchParams.get('handlingParty');
  const accommodationId = url.searchParams.get('accommodationId');
  const count = tickets.filter(
    (ticket) =>
      ticket.status !== 'COMPLETED' &&
      (!handlingParty || ticket.handlingParty === handlingParty) &&
      (!accommodationId || ticket.accommodationId === accommodationId),
  ).length;
  return { count };
}

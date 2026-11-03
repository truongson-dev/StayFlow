/**
 * Ticket routes below `/tickets`: `mine` is the Agency's own list, `agency/<id>` an Agency ticket (it has no hotel)
 * and `<hotel>/<id>` a hotel ticket. Hotel ids are UUIDs, so they never read as `agency`.
 */
export type TicketRoute =
  { kind: 'list'; own: boolean } | { kind: 'thread'; accommodationId: string | null; id: string };

export function ticketRoute(view: string, ownOnly: boolean): TicketRoute {
  const [first, id] = view.split('/').map(decodeURIComponent);
  if (first && id) return { kind: 'thread', accommodationId: first === 'agency' ? null : first, id };
  return { kind: 'list', own: ownOnly || first === 'mine' };
}

/** The inbox prefix preserves existing detail links and browser navigation. */
export function ticketWorkspace(view: string, ownOnly: boolean) {
  const inbox = view === 'inbox' || view.startsWith('inbox/');
  return { inbox, route: ticketRoute(inbox ? view.slice(6) : view, ownOnly) };
}

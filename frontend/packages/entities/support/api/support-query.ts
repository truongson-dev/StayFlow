import { throwIfAborted } from '@repo/shared/lib';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  ticketSchema,
  ticketMessageSchema,
  supportPageSchema,
  openTicketCountSchema,
  type HandlingParty,
} from '../model/support.schema';
export const supportKeys = { all: (scope: string) => ['support', scope] as const };
/** A null hotel addresses the Agency's own tickets to Admin. */
export const ticketPath = (hotel: string | null, id?: string) =>
  (hotel === null
    ? '/api/support/agency-tickets'
    : `/api/support/accommodations/${encodeURIComponent(hotel)}/tickets`) + (id ? '/' + encodeURIComponent(id) : '');
/** Omitted hotel lists every ticket the actor may see; null lists the Agency's own tickets. */
const listPath = (hotel?: string | null) => (hotel === undefined ? '/api/support/tickets' : ticketPath(hotel));
const listKey = (hotel?: string | null) => (hotel === null ? ['agency'] : ['hotel', hotel ?? null]);
export function ticketsQueryOptions(client: HttpClient, scope: string, hotel?: string | null, page = 0) {
  return queryOptions({
    queryKey: [...supportKeys.all(scope), 'list', ...listKey(hotel), page],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(listPath(hotel), supportPageSchema(ticketSchema), {
          query: { page, size: 20 },
          signal,
        }),
      ),
    refetchInterval: 15000,
  });
}
/**
 * Tickets not yet completed among those the viewer lists: those `handlingParty` handles when given (Admin's and an
 * Agency's own queue), and in one hotel when `accommodationId` is given (the Owner's hotel).
 */
export function openTicketCountQueryOptions(
  client: HttpClient,
  scope: string,
  filter: { handlingParty?: HandlingParty; accommodationId?: string } = {},
) {
  return queryOptions({
    queryKey: [...supportKeys.all(scope), 'open-count', filter.handlingParty ?? null, filter.accommodationId ?? null],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/support/tickets/open-count', openTicketCountSchema, {
          query: { ...filter },
          signal,
        }),
      ).count,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });
}
export function ticketQueryOptions(client: HttpClient, scope: string, hotel: string | null, id: string) {
  return queryOptions({
    queryKey: [...supportKeys.all(scope), hotel, id],
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(ticketPath(hotel, id), ticketSchema, { signal })),
    refetchInterval: 15000,
  });
}
export function ticketMessagesQueryOptions(
  client: HttpClient,
  scope: string,
  hotel: string | null,
  id: string,
  internal = false,
) {
  return infiniteQueryOptions({
    queryKey: [...supportKeys.all(scope), hotel, id, internal ? 'internal-notes' : 'messages'],
    initialPageParam: 0,
    queryFn: async ({ signal, pageParam }) =>
      unwrapApiResult(
        await client.request(ticketPath(hotel, id) + '/messages', supportPageSchema(ticketMessageSchema), {
          query: { page: pageParam, size: 50, ...(internal ? { internal: true } : {}) },
          signal,
        }),
      ),
    getNextPageParam: (last) => (last.hasNext ? last.page + 1 : undefined),
    refetchInterval: 15000,
  });
}

/** Complete authorized collection for client-side feed filters and status totals. */
export function ticketCollectionQueryOptions(client: HttpClient, scope: string, hotel?: string | null) {
  return queryOptions({
    queryKey: [...supportKeys.all(scope), 'collection', ...listKey(hotel)],
    queryFn: async ({ signal }) => {
      const tickets = new Map<string, import('../model/support.schema').SupportTicket>();
      for (let page = 0; ; page++) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await client.request(listPath(hotel), supportPageSchema(ticketSchema), {
            query: { page, size: 100 },
            signal,
          }),
        );
        for (const ticket of result.items) tickets.set(ticket.id, ticket);
        if (!result.hasNext) return [...tickets.values()];
      }
    },
    refetchInterval: 15000,
  });
}

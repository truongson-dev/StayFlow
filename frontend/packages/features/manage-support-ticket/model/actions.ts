import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  ticketSchema,
  ticketMessageSchema,
  ticketPath,
  supportKeys,
  categorySchema,
  agencyCategorySchema,
  ticketStatusSchema,
  handlingPartySchema,
  type TicketCategory,
  type TicketStatus,
  type HandlingParty,
} from '@repo/entities/support';
export const supportContentSchema = z.string().trim().min(1);
/** A null `accommodationId` is the Agency's own ticket to Admin; it has its own categories and is never transferred. */
export type SupportAction =
  | { kind: 'open'; accommodationId: string | null; category: TicketCategory; content: string }
  | { kind: 'reply'; accommodationId: string | null; id: string; content: string; internal?: boolean }
  | { kind: 'status'; accommodationId: string | null; id: string; status: TicketStatus }
  | { kind: 'transfer'; accommodationId: string; id: string; handlingParty: HandlingParty };
/** Rejects a category the ticket's side may not open with before any request is sent. */
export const openCategory = (accommodationId: string | null, category: unknown) =>
  (accommodationId === null ? agencyCategorySchema : categorySchema).parse(category);
export function manageSupportMutationOptions({
  client,
  queryClient,
  sessionScope,
  getScope,
}: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async (action: SupportAction) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const result = await executeSupportAction(client, action);
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await queryClient.invalidateQueries({ queryKey: supportKeys.all(sessionScope) });
      return result;
    },
  });
}

/** Shared request builder for direct mutations and the attachment submission workflow. */
export async function executeSupportAction(client: HttpClient, action: SupportAction) {
  const base = ticketPath(action.accommodationId, action.kind === 'open' ? undefined : action.id);
  if (action.kind === 'reply') {
    return unwrapApiResult(
      await client.request(base + '/messages', ticketMessageSchema, {
        method: 'POST',
        json: { content: supportContentSchema.parse(action.content), ...(action.internal ? { internal: true } : {}) },
      }),
    );
  } else {
    const suffix = action.kind === 'status' ? '/status' : action.kind === 'transfer' ? '/handling-party' : '';
    const json =
      action.kind === 'open'
        ? {
            category: openCategory(action.accommodationId, action.category),
            content: supportContentSchema.parse(action.content),
          }
        : action.kind === 'status'
          ? { status: ticketStatusSchema.parse(action.status) }
          : { handlingParty: handlingPartySchema.parse(action.handlingParty) };
    return unwrapApiResult(
      await client.request(base + suffix, ticketSchema, { method: action.kind === 'open' ? 'POST' : 'PUT', json }),
    );
  }
}

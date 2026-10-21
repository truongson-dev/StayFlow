import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
export interface AssistantDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
export const assistantPath = (id: string) => `/api/ai/accommodations/${encodeURIComponent(id)}/chat`;
export const assistantCitationSchema = z.object({
  actionId: z.string(),
  type: z.string(),
  label: z.string(),
  asOf: z.string(),
});
export const assistantReplySchema = z.object({
  conversationId: z.string(),
  status: z.enum(['SUCCESS', 'CLARIFY', 'REJECT']),
  message: z.string(),
  messageId: z.string(),
  citations: z.array(assistantCitationSchema),
  createdAt: z.string().datetime({ offset: true }),
  accommodationId: z.string(),
});
export const assistantMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['USER', 'ASSISTANT']),
  message: z.string(),
  status: z.string(),
  citations: z.array(assistantCitationSchema),
  createdAt: z.string().datetime({ offset: true }),
  accommodationId: z.string(),
});
export type AssistantCitation = z.infer<typeof assistantCitationSchema>;
export const assistantKeys = (deps: AssistantDependencies) =>
  ['assistant', deps.sessionScope, deps.accommodationId] as const;
export function assistantConversationsQuery(deps: AssistantDependencies) {
  return queryOptions({
    queryKey: [...assistantKeys(deps), 'conversations'],
    retry: false,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await deps.client.request(
          `${assistantPath(deps.accommodationId)}/conversations`,
          z.array(
            z.object({ id: z.string(), title: z.string(), updatedAt: z.string(), pinnedAt: z.string().nullable() }),
          ),
          { signal },
        ),
      ),
  });
}
export function assistantHistoryQuery(deps: AssistantDependencies, id: string | null) {
  return queryOptions({
    queryKey: [...assistantKeys(deps), 'history', id],
    enabled: !!id,
    retry: false,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await deps.client.request(
          `${assistantPath(deps.accommodationId)}/conversations/${encodeURIComponent(id ?? '')}`,
          z.array(assistantMessageSchema),
          { signal },
        ),
      ),
  });
}
export function assistantUsageQuery(deps: AssistantDependencies) {
  return queryOptions({
    queryKey: [...assistantKeys(deps), 'usage'],
    retry: false,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await deps.client.request(
          `${assistantPath(deps.accommodationId)}/usage`,
          z.object({ percent: z.number().min(0).max(100), pending: z.boolean().optional() }),
          { signal },
        ),
      ),
  });
}
export interface AssistantSource {
  type: string;
  id: string;
  accommodationId: string;
}
export async function resolveAssistantCitation(deps: AssistantDependencies, actionId: string) {
  return unwrapApiResult(
    await deps.client.request(
      `${assistantPath(deps.accommodationId)}/actions/${encodeURIComponent(actionId)}`,
      z.object({ type: z.string(), id: z.string(), accommodationId: z.string() }),
    ),
  );
}

/** Only individual records can open a drawer. Aggregate provenance stays text. */
export const assistantRecordPermissions: Readonly<Record<string, string>> = {
  BOOKING: 'booking.booking.read',
  STAFF: 'staff.account.read',
  ROOM: 'property.room.read',
  INVENTORY_ITEM: 'inventory.item.read',
  RESERVATION: 'reservation.reservation.read',
  TASK: 'task.task.read',
  DEBT: 'finance.debt.read',
  BOOKING_FOLIO: 'billing.folio.read',
  RESERVATION_FOLIO: 'billing.folio.read',
  GUEST: 'guest.guest.read',
  INVENTORY_DOCUMENT: 'inventory.document.read',
  SERVICE_ORDER: 'inventory.service_order.read',
  EINVOICE: 'einvoice.invoice.read',
  AUDIT_EVENT: 'audit.event.read',
};

/** Only fixed progress states and backend-validated answers cross the stream boundary. */
export const assistantProgressSchema = z.object({ stage: z.enum(['CHECKING', 'LOOKING_UP', 'WRITING', 'VALIDATING']) });
export const assistantDeltaSchema = z.object({ text: z.string().max(200) });
/** False when the answer finished and was saved before the stop arrived. */
export const assistantCancelSchema = z.object({ cancelled: z.boolean() });
export type AssistantReply = z.infer<typeof assistantReplySchema>;
export type AssistantProgress = z.infer<typeof assistantProgressSchema>['stage'];

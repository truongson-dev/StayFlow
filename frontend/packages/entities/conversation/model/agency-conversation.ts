import { z } from 'zod';
import { messageSchema } from './conversation';

/** AgencyConversationResponses.kt: personal membership identity, no hotel or guest scope. */
export const agencyMessageSchema = messageSchema
  .pick({
    id: true,
    body: true,
    clientMessageId: true,
    createdAt: true,
    updatedAt: true,
    attachments: true,
  })
  .extend({
    senderMembershipId: z.string().min(1),
    senderName: z.string(),
    mentionedMembershipIds: z.array(z.string()),
  });
export const agencyConversationSchema = z.object({
  organizationId: z.string().min(1),
  currentMembershipId: z.string().min(1),
  items: z.array(agencyMessageSchema),
  nextBeforeId: z.string().nullable(),
  unreadCount: z.number().int().safe().nonnegative(),
});
export type AgencyMessage = z.infer<typeof agencyMessageSchema>;
export type AgencyConversation = z.infer<typeof agencyConversationSchema>;

/** Pages run newest-to-oldest, each page contains chronological messages. Latest data wins on overlap. */
export function agencyConversationMessages(pages: readonly AgencyConversation[]): AgencyMessage[] {
  const seen = new Map<string, AgencyMessage>();
  for (const page of pages) for (const item of page.items) if (!seen.has(item.id)) seen.set(item.id, item);
  const order = new Set([...pages].reverse().flatMap((page) => page.items.map((item) => item.id)));
  return [...order].map((id) => seen.get(id)!);
}

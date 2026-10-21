import { z } from 'zod';
/** Categories a hotel (Owner or staff) may open a ticket with. */
export const categorySchema = z.enum(['BUG', 'TECHNICAL', 'USAGE', 'FEEDBACK', 'OTHER']);
/** Categories an Agency may open its own ticket to Admin with. */
export const agencyCategorySchema = z.enum(['BUG', 'FEEDBACK', 'SUGGESTION', 'SUPPORT']);
export const ticketCategorySchema = z.enum([...categorySchema.options, 'SUGGESTION', 'SUPPORT']);
export const ticketStatusSchema = z.enum(['OPEN', 'ACCEPTED', 'COMPLETED']);
export const handlingPartySchema = z.enum(['AGENCY', 'ADMIN']);
const sender = {
  senderType: z.enum(['OWNER', 'STAFF', 'AGENCY', 'ADMIN']),
  senderId: z.string(),
  /** R7-20: the author's display name; null when the account keeps none (the role still says who wrote). */
  senderName: z.string().nullable().optional(),
};
export const ticketSchema = z.object({
  id: z.string(),
  /** Readable `TK<YY>-<NNNN>`, numbered per hotel (per Agency for an Agency ticket) and year; unique only within it. */
  code: z.string(),
  /** Null on an Agency ticket, which carries `agencyId` instead and is always handled by Admin. */
  accommodationId: z.string().nullable(),
  agencyId: z.string().nullable(),
  ...sender,
  /** Optional for compatibility with servers predating sender contacts. */
  senderEmail: z.string().nullable().optional(),
  senderPhone: z.string().nullable().optional(),
  category: ticketCategorySchema,
  content: z.string(),
  status: ticketStatusSchema,
  handlingParty: handlingPartySchema,
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const ticketMessageSchema = z.object({
  id: z.string(),
  ticketId: z.string(),
  internal: z.boolean().default(false),
  ...sender,
  content: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
});
/** How many tickets the viewer lists are not yet completed; answers the Console sidebar count. */
export const openTicketCountSchema = z.object({ count: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) });
export function supportPageSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), page: z.number().int(), size: z.number().int(), hasNext: z.boolean() });
}
export type SupportTicket = z.infer<typeof ticketSchema>;
export type SupportMessage = z.infer<typeof ticketMessageSchema>;
export type SupportCategory = z.infer<typeof categorySchema>;
export type AgencyCategory = z.infer<typeof agencyCategorySchema>;
export type TicketCategory = z.infer<typeof ticketCategorySchema>;
export type HandlingParty = z.infer<typeof handlingPartySchema>;
export type TicketStatus = z.infer<typeof ticketStatusSchema>;
export function canHandleTicket(ticket: SupportTicket, actorType: string) {
  return ticket.handlingParty === actorType && ticket.status !== 'COMPLETED';
}

export const supportAttachmentSchema = z.object({
  id: z.string(),
  ticketId: z.string(),
  messageId: z.string().nullable(),
  originalFilename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().positive(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type SupportAttachment = z.infer<typeof supportAttachmentSchema>;

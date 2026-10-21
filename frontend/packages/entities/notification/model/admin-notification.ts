import { z } from 'zod';
const id = z.string().min(1).max(1024);
/**
 * The platform-wide Admin inbox: Support ticket notices identify a ticket and forwarded plan requests
 * identify a subscription request, which may cover multiple hotels.
 */
export const adminNotificationSchema = z
  .object({
    id,
    kind: z.enum([
      'SUPPORT_TICKET_OPENED',
      'SUPPORT_TICKET_TRANSFERRED',
      'SUPPORT_TICKET_REPLIED',
      'SUBSCRIPTION_REQUEST_FORWARDED',
    ]),
    ticketId: id.nullable(),
    subscriptionRequestId: id.nullish(),
    accommodationId: id.nullish(),
    title: z.string(),
    body: z.string(),
    params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).nullish(),
    createdAt: z.iso.datetime({ offset: true }),
    readAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .refine(
    (item) =>
      item.kind === 'SUBSCRIPTION_REQUEST_FORWARDED'
        ? !!item.subscriptionRequestId && item.ticketId === null && !item.accommodationId
        : !!item.ticketId && !item.subscriptionRequestId,
    { message: 'Notification target must match its kind' },
  );
export const adminNotificationPageSchema = z.object({
  items: z.array(adminNotificationSchema),
  nextCursor: z.string().nullable(),
});
export type AdminNotification = z.infer<typeof adminNotificationSchema>;
export type AdminNotificationPage = z.infer<typeof adminNotificationPageSchema>;

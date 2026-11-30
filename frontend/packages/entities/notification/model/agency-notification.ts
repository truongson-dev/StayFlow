import { z } from 'zod';
const id = z.string().min(1).max(1024);
export const agencyNotificationKinds = [
  'SUPPORT_TICKET_OPENED',
  'SUPPORT_TICKET_TRANSFERRED',
  'SUPPORT_TICKET_REPLIED',
  'SUPPORT_TICKET_STATUS_CHANGED',
  'TRIAL_REQUEST_SUBMITTED',
  'TRIAL_REQUEST_RELEASED',
  'AGENCY_CLIENTS_TRANSFERRED',
  'SUBSCRIPTION_EXPIRING',
  'SUBSCRIPTION_REQUEST_SUBMITTED',
] as const;
/**
 * The platform-wide Agency console inbox. `targetId` is the ticket, trial request, hotel or subscription request an item announces;
 * `accommodationId` is the hotel of a hotel ticket or plan reminder and absent for the Agency's own ticket.
 */
export const agencyNotificationSchema = z.object({
  id,
  kind: z.enum(agencyNotificationKinds),
  targetId: id.nullable(),
  accommodationId: id.nullable(),
  title: z.string(),
  body: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).nullish(),
  createdAt: z.iso.datetime({ offset: true }),
  readAt: z.iso.datetime({ offset: true }).nullable(),
});
export const agencyNotificationPageSchema = z.object({
  items: z.array(agencyNotificationSchema),
  nextCursor: z.string().nullable(),
});
export type AgencyNotification = z.infer<typeof agencyNotificationSchema>;
export type AgencyNotificationKind = AgencyNotification['kind'];
export type AgencyNotificationPage = z.infer<typeof agencyNotificationPageSchema>;

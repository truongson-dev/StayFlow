import { z } from 'zod';
import { subscriptionOperationSchema } from './subscription-selection';

export const subscriptionRequestStatusSchema = z.enum([
  'PENDING_AGENCY',
  'FORWARDED_TO_ADMIN',
  'ACTIVATED',
  'REJECTED',
  'CANCELLED',
]);
export type SubscriptionRequestStatus = z.infer<typeof subscriptionRequestStatusSchema>;

/** An Owner's "Chốt gói": reviewed by the managing Agency, then activated or rejected by the platform Admin. */
export const subscriptionRequestSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  agencyId: z.string(),
  accommodationIds: z.array(z.string()),
  subscriptionId: z.string().nullable(),
  operation: subscriptionOperationSchema,
  planCode: z.string(),
  optionCodes: z.array(z.string()),
  optionQuantities: z.record(z.string(), z.number().int().min(1).max(100000)).default({}),
  months: z.number().int(),
  quotedAmount: z.number().int().nonnegative(),
  status: subscriptionRequestStatusSchema,
  revision: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  forwardedAt: z.string().nullable(),
  forwardNote: z.string().nullable(),
  decidedAt: z.string().nullable(),
  rejectReason: z.string().nullable(),
  agreedAmount: z.number().int().nonnegative().nullable(),
});
export type SubscriptionRequest = z.infer<typeof subscriptionRequestSchema>;
export const subscriptionRequestPageSchema = z.object({
  items: z.array(subscriptionRequestSchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
});

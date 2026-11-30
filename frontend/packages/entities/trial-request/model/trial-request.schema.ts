import { z } from 'zod';
export const trialRequestStatusSchema = z.enum(['OPEN', 'CLAIMED', 'COMPLETED', 'CANCELLED']);
/** INVALID marks spam or fake details: the backend closes it without mailing the visitor. */
export const trialRequestCancelReasonSchema = z.enum(['UNREACHABLE', 'NO_LONGER_NEEDED', 'INVALID', 'OTHER']);
/** Internal description of a cancellation; required for OTHER and never mailed to the visitor. */
export const TRIAL_REQUEST_CANCEL_NOTE_MAX = 500;
export const trialRequestSchema = z.object({
  id: z.string(),
  code: z.string(),
  fullName: z.string(),
  /** Null when another Agency holds the request: the backend hides the customer contact. */
  phone: z.string().nullable(),
  email: z.string().nullable(),
  need: z.string(),
  note: z.string().nullable(),
  status: trialRequestStatusSchema,
  /** Resource scope from the server; action permission and status are checked separately. */
  canHandle: z.boolean().optional(),
  claimedByAgencyId: z.string().nullable(),
  claimedByAgencyName: z.string().nullable(),
  claimedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Null before cancellation, for earlier cancellations, and for anyone but Admin and the holding Agency. */
  cancelReason: trialRequestCancelReasonSchema.nullable(),
  cancelNote: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const trialRequestPageSchema = z.object({
  items: z.array(trialRequestSchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
  total: z.number().int().nonnegative(),
  statusCounts: z.object({
    OPEN: z.number().int().nonnegative(),
    CLAIMED: z.number().int().nonnegative(),
    COMPLETED: z.number().int().nonnegative(),
    CANCELLED: z.number().int().nonnegative(),
  }),
});
export type TrialRequest = z.infer<typeof trialRequestSchema>;
export type TrialRequestStatus = z.infer<typeof trialRequestStatusSchema>;
export type TrialRequestCancelReason = z.infer<typeof trialRequestCancelReasonSchema>;

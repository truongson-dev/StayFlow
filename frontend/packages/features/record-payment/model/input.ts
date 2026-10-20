import { z } from 'zod';
import { financialTargetSchema, paymentMethodSchema } from '@repo/entities/folio';

// Source: billing/adapter/inbound/web/request/BillingRequests.kt (RecordPaymentRequest) and BillingController.kt.
// [idempotencyKey] is made once per user intent and reused on its retries, so a repeated submit records one payment.
export const recordPaymentBodySchema = z.object({
  idempotencyKey: z.string().min(1).max(200),
  amount: z.number().int().min(1),
  method: paymentMethodSchema,
  reference: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().min(1).max(500).optional(),
});
export const recordPaymentInputSchema = financialTargetSchema.and(recordPaymentBodySchema);
export type RecordPaymentInput = z.infer<typeof recordPaymentInputSchema>;

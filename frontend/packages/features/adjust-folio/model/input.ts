import { z } from 'zod';
import { financialTargetSchema } from '@repo/entities/folio';

// Source: billing/adapter/inbound/web/request/BillingRequests.kt (AdjustFolioRequest). A signed, non-zero line: a fee
// the desk adds is positive, a reduction negative. The reason becomes its description.
export const adjustFolioInputSchema = financialTargetSchema.and(
  z.object({
    // Labels the room the line belongs to; the line stays on this folio.
    reservationId: z.string().min(1).optional(),
    amount: z
      .number()
      .int()
      .refine((value) => value !== 0, 'Amount must not be zero'),
    reason: z.string().trim().min(1).max(300),
  }),
);
export type AdjustFolioInput = z.infer<typeof adjustFolioInputSchema>;

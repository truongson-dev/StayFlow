import { z } from 'zod';
import { debtContactInput } from '@repo/entities/debt';
import { financialTargetSchema } from '@repo/entities/folio';

// Source: billing/adapter/inbound/web/request/BillingRequests.kt (TransferToReceivableRequest) and BillingController.kt.
// "Chuyển công nợ" settles the whole remaining balance with a DIRECT_BILL payment owed by [partyName]: Finance opens the
// receivable and no cash line or shift is involved. [amount] is the balance the desk saw; a different current balance
// is BILLING_TRANSFER_BALANCE_CHANGED. [idempotencyKey] is made once per intent and reused on its retries, so another
// party or contact is another intent. The contact is stored on the opened debt as given, a known party's included.
export const transferFolioReceivableBodySchema = z.object({
  idempotencyKey: z.string().min(1).max(200),
  amount: z.number().int().min(1),
  partyName: z.string().trim().min(1).max(160),
  note: z.string().trim().min(1).max(500).optional(),
  contactName: debtContactInput.contactName.optional(),
  contactPhone: debtContactInput.contactPhone.optional(),
  contactEmail: debtContactInput.contactEmail.optional(),
});
export const transferFolioReceivableInputSchema = financialTargetSchema.and(transferFolioReceivableBodySchema);
export type TransferFolioReceivableInput = z.infer<typeof transferFolioReceivableInputSchema>;

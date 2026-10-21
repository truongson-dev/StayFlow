import { z } from 'zod';

// Source: finance/adapter/inbound/web/request (OpenCashShiftRequest) and FinanceCashShiftController.kt; the backend
// takes no Idempotency-Key here and answers FINANCE_SHIFT_ALREADY_OPEN to a second open.
export const openCashShiftInputSchema = z.object({
  openingCash: z.number().int().min(0),
  note: z.string().trim().min(1).max(500).optional(),
});
export type OpenCashShiftInput = z.infer<typeof openCashShiftInputSchema>;

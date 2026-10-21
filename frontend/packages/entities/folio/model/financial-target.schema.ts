import { z } from 'zod';

/** Public financial routes have either legacy booking provenance or an actual folio, optionally scoped to one stay. */
export const financialTargetSchema = z.union([
  z.object({ bookingId: z.string().min(1), folioId: z.never().optional(), reservationId: z.never().optional() }),
  z.object({
    folioId: z.string().min(1),
    reservationId: z.string().min(1).optional(),
    bookingId: z.never().optional(),
  }),
]);
export type FinancialTarget = z.infer<typeof financialTargetSchema>;

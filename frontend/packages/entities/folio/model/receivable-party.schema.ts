import { z } from 'zod';

// Source: billing/adapter/inbound/web/response/ReservationFolioResponses.kt (ReceivablePartiesResponse).
export const receivablePartySchema = z.object({
  name: z.string(),
  /** The whole contact of the party's latest debt that has one; absent parts are `null`. */
  contactName: z.string().nullable(),
  contactPhone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  /** What the party still owes across its receivables; `null` for an actor without `finance.debt.read`. */
  remaining: z.number().int().nullable(),
});
export const receivablePartiesSchema = z.object({ parties: z.array(receivablePartySchema) });
export type ReceivableParty = z.infer<typeof receivablePartySchema>;

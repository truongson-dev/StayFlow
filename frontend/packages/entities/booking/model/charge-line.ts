import { z } from 'zod';
import { parseMoney } from '@repo/shared/lib';

/**
 * The VAT of one extra charge (CO-02); its price is before VAT and the folio adds it. `HOTEL_RATE` is the hotel's
 * `tax.vat` (minibar water, laundry), `FULL_RATE` 10 % for beer, spirits and tobacco, which the 8 % reduction leaves out
 * (NQ 204/2025/QH15), `NONE` no VAT for damage compensation.
 */
export const chargeVatSchema = z.enum(['HOTEL_RATE', 'FULL_RATE', 'NONE']);
export type ChargeVat = z.infer<typeof chargeVatSchema>;

/**
 * One extra charge (backend `CheckoutChargeLineInput`) of the booking checkout's `charges` step or of one room leaving
 * alone (CO-04).
 */
export const checkoutChargeLineSchema = z
  .object({
    description: z.string().trim().min(1).max(300),
    quantity: z.number().int().min(1).max(10000),
    unitAmount: z.number().int().min(0).max(1_000_000_000_000),
    vat: chargeVatSchema,
    /** The room the charge belongs to; a booking checkout with several rooms must name it. */
    bookingRoomId: z.string().min(1).optional(),
  })
  .refine((line) => Number.isSafeInteger(line.quantity * line.unitAmount), {
    message: 'Charge amount exceeds the exact range',
  });

/** The server validates captured VAT and the resulting complete folio again before committing. */
export const checkoutChargeLinesSchema = z
  .array(checkoutChargeLineSchema)
  .max(50)
  .refine((lines) => Number.isSafeInteger(lines.reduce((sum, line) => sum + line.quantity * line.unitAmount, 0)), {
    message: 'Charge total exceeds the exact range',
  });
export type CheckoutChargeLine = z.infer<typeof checkoutChargeLineSchema>;

/** One extra charge as typed at the desk; `key` keeps form rows stable. */
export interface ChargeLineDraft {
  key: string;
  description: string;
  quantity: string;
  unitAmount: string;
  vat: ChargeVat;
  bookingRoomId?: string;
}

/** Lines the backend accepts, or null when one of them breaks its rules; blank rows are dropped. */
export function parseChargeLines(drafts: readonly ChargeLineDraft[]): CheckoutChargeLine[] | null {
  const lines: CheckoutChargeLine[] = [];
  for (const draft of drafts) {
    if (!draft.description.trim() && !draft.unitAmount.trim()) continue;
    const line = checkoutChargeLineSchema.safeParse({
      description: draft.description,
      quantity: Number(draft.quantity),
      unitAmount: parseMoney(draft.unitAmount),
      vat: draft.vat,
      ...(draft.bookingRoomId ? { bookingRoomId: draft.bookingRoomId } : {}),
    });
    if (!line.success) return null;
    lines.push(line.data);
  }
  const result = checkoutChargeLinesSchema.safeParse(lines);
  return result.success ? result.data : null;
}

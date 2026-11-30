import { z } from 'zod';

// Source: pricing/adapter/inbound/web/response/PricingResponses.kt (StayQuoteResponse) and the quote request of
// PricingRequestDeserializers.kt. The front desk reads quotes; the price catalog behind them (room type rates,
// seasons, vouchers) is read by the Console from the sibling models of this slice.
export const quoteRatePlanSchema = z.enum(['HOUR', 'DAY', 'OVERNIGHT']);

/** One business date the room is charged on, with the seasons covering that date. */
export const pricedDateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  seasonPct: z.number().int(),
  amount: z.number().int(),
});
/**
 * A stay is priced per business date (contract 02 §2): `dates` sum to `roomTotal`. `seasonPct` is the seasons'
 * percentage when every date shares it, else the effective uplift of the whole room, so show `dates` when they differ.
 */
export const roomQuoteSchema = z.object({
  roomTypeId: z.string(),
  ratePlan: quoteRatePlanSchema,
  nights: z.number().int(),
  hours: z.number().int(),
  baseAmount: z.number().int(),
  seasonPct: z.number().int(),
  roomTotal: z.number().int(),
  dates: z.array(pricedDateSchema),
});
/** `total` is before VAT; `vat` is what the folio will add at `vatPercent` (0 while `tax.vat` is off). */
export const stayQuoteSchema = z.object({
  rooms: z.array(roomQuoteSchema),
  nights: z.number().int(),
  hours: z.number().int(),
  subtotal: z.number().int(),
  discount: z.number().int(),
  total: z.number().int(),
  vatPercent: z.number().int(),
  vat: z.number().int(),
  totalWithVat: z.number().int(),
  voucherCode: z.string().nullable(),
});

/** `POST /quotes`: instants with offset; [bookingId] re-quotes an existing booking without counting its own voucher use. */
export interface QuoteInput {
  checkIn: string;
  checkOut: string;
  rooms: { roomTypeId: string; ratePlan?: z.infer<typeof quoteRatePlanSchema> }[];
  voucherCode?: string;
  bookingId?: string;
}

export type PricedDate = z.infer<typeof pricedDateSchema>;
export type RoomQuote = z.infer<typeof roomQuoteSchema>;
export type StayQuote = z.infer<typeof stayQuoteSchema>;

/** Consecutive dates sold at the same season and amount, e.g. five plain nights then one festival night. */
export interface PricedDateRun {
  from: string;
  to: string;
  nights: number;
  seasonPct: number;
  amount: number;
}

/** Whether a room's dates carry different seasons, so its single `seasonPct` would hide which nights cost more. */
export const hasMixedSeasons = (room: RoomQuote) => new Set(room.dates.map((date) => date.seasonPct)).size > 1;

/** Groups a room's dates into runs of the same season and per-night amount, in date order. */
export function pricedDateRuns(dates: readonly PricedDate[]): PricedDateRun[] {
  const runs: PricedDateRun[] = [];
  for (const { date, seasonPct, amount } of dates) {
    const last = runs[runs.length - 1];
    if (last && last.seasonPct === seasonPct && last.amount === amount && nextDate(last.to) === date) {
      last.to = date;
      last.nights += 1;
    } else runs.push({ from: date, to: date, nights: 1, seasonPct, amount });
  }
  return runs;
}

const nextDate = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

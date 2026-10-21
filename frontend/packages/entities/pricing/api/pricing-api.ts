import type { HttpClient } from '@repo/shared/api';
import { stayQuoteSchema, type QuoteInput } from '../model/pricing.schema';

export function createPricingApi(client: HttpClient) {
  return {
    /** A read over POST: the quote changes nothing. */
    quote: (accommodationId: string, input: QuoteInput, signal?: AbortSignal) =>
      client.request(`/api/pricing/accommodations/${encodeURIComponent(accommodationId)}/quotes`, stayQuoteSchema, {
        method: 'POST',
        signal,
        cache: 'no-store',
        json: {
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          rooms: input.rooms,
          ...(input.voucherCode?.trim() ? { voucherCode: input.voucherCode.trim() } : {}),
          ...(input.bookingId ? { bookingId: input.bookingId } : {}),
        },
      }),
  };
}

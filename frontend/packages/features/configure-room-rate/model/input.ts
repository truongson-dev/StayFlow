import { z } from 'zod';
import { MAX_PRICING_AMOUNT } from '@repo/entities/pricing';

// Source: pricing/adapter/inbound/web/request/PricingRequests.kt (UpdateRoomTypeRateRequest): all four prices required.
const price = z.number().int().min(0).max(MAX_PRICING_AMOUNT);
export const roomRateInputSchema = z.object({
  priceDay: price,
  priceFirstHour: price,
  priceExtraHour: price,
  priceOvernight: price,
});
export type RoomRateInput = z.infer<typeof roomRateInputSchema>;

import { z } from 'zod';

// Source: backend/src/main/kotlin/com/diid/stayflow/pricing/adapter/inbound/web/response/PricingResponses.kt
/** Whole-dong amounts; `MAX_PRICING_AMOUNT` in pricing/domain/model/RoomTypeRate.kt bounds every price. */
export const MAX_PRICING_AMOUNT = 100_000_000_000;
const amount = z.number().int().min(0).max(MAX_PRICING_AMOUNT);

export const roomRateSchema = z.object({
  priceDay: amount,
  priceFirstHour: amount,
  priceExtraHour: amount,
  priceOvernight: amount,
  updatedAt: z.iso.datetime({ offset: true }),
});

/** One room type of the hotel with its price list; `rate` is null until a price is set. */
export const roomTypeRateSchema = z.object({
  roomTypeId: z.string(),
  roomTypeCode: z.string(),
  roomTypeName: z.string(),
  roomTypeActive: z.boolean(),
  rate: roomRateSchema.nullable(),
});
export const roomTypeRateListSchema = z.object({ items: z.array(roomTypeRateSchema) });

export type RoomRate = z.infer<typeof roomRateSchema>;
export type RoomTypeRate = z.infer<typeof roomTypeRateSchema>;

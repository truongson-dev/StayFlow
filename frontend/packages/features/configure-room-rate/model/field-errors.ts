import { parseMoney, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { roomRateInputSchema, type RoomRateInput } from './input';

/** The four prices of a room type in visual order; every one is required. */
export const roomRateFieldOrder = ['priceDay', 'priceOvernight', 'priceFirstHour', 'priceExtraHour'] as const;
export type RoomRateField = (typeof roomRateFieldOrder)[number];

/** The typed prices as whole dong; null for text that is not a whole, non-negative amount. */
export function parseRoomRate(text: Record<RoomRateField, string>): Record<RoomRateField, number | null> {
  return {
    priceDay: parseMoney(text.priceDay),
    priceOvernight: parseMoney(text.priceOvernight),
    priceFirstHour: parseMoney(text.priceFirstHour),
    priceExtraHour: parseMoney(text.priceExtraHour),
  };
}

const price = (issue: { code: string }) =>
  issue.code === 'too_big'
    ? { key: 'Số tiền vượt mức tối đa cho phép. Nhập số tiền nhỏ hơn.' }
    : { key: 'Nhập số tiền nguyên, không âm (VND).' };

/**
 * Why `roomRateInputSchema` refuses the typed prices, by field: each must be a whole, non-negative amount (text
 * that is not one reaches it as null) up to the pricing limit.
 */
export function roomRateFieldErrors(text: Record<RoomRateField, string>): FieldErrors<RoomRateField> {
  return zodFieldErrors(roomRateInputSchema.safeParse(parseRoomRate(text)).error, roomRateFieldOrder, {
    priceDay: price,
    priceOvernight: price,
    priceFirstHour: price,
    priceExtraHour: price,
  });
}

/** The prices to save once `roomRateFieldErrors` found nothing. */
export function roomRateInput(text: Record<RoomRateField, string>): RoomRateInput {
  return roomRateInputSchema.parse(parseRoomRate(text));
}

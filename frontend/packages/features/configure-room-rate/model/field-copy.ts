import type { RoomRateField } from './field-errors';

/**
 * The label and the plain explanation of each of the four prices, in the Vietnamese source copy the Console
 * translates. The price list editor and the room type form ask for the same four prices with the same words.
 */
export const roomRateFieldCopy: Record<RoomRateField, { label: string; hint: string }> = {
  priceDay: { label: 'Giá theo ngày', hint: 'Giá một ngày lưu trú.' },
  priceOvernight: { label: 'Giá qua đêm', hint: 'Giá một đêm theo khung giờ qua đêm của khách sạn.' },
  priceFirstHour: { label: 'Giá giờ đầu', hint: 'Giá giờ đầu tiên khi thuê theo giờ.' },
  priceExtraHour: { label: 'Giá mỗi giờ tiếp theo', hint: 'Giá mỗi giờ sau giờ đầu.' },
};

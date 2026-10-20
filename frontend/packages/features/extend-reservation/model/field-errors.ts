import type { FieldErrors } from '@repo/shared/lib';
import { extendReservationInputSchema } from './input';

/** Extension fields in visual order: the new check-out instant (date and time). */
export const extendReservationFieldOrder = ['checkOut'] as const;
export type ExtendReservationField = (typeof extendReservationFieldOrder)[number];

/**
 * Problems of an extension: `checkOut` is the new instant ('' while the date or time is missing) and must lie after
 * both the current check-out and `now`.
 */
export function extendReservationFieldErrors(input: {
  reservationId: string;
  checkOut: string;
  currentCheckOut: string;
  now: string;
}): FieldErrors<ExtendReservationField> {
  const { reservationId, checkOut, currentCheckOut, now } = input;
  if (!extendReservationInputSchema.safeParse({ reservationId, checkOut }).success)
    return { checkOut: { key: 'Chọn ngày và giờ trả phòng mới.' } };
  if (Date.parse(checkOut) <= Math.max(Date.parse(currentCheckOut), Date.parse(now)))
    return { checkOut: { key: 'Giờ trả phòng mới phải sau giờ trả phòng hiện tại và sau thời điểm này.' } };
  return {};
}

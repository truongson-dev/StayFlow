import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { cancelBookingInputSchema, type CancelBookingInput } from './input';

/** Booking cancellation fields in visual order. */
export const cancelBookingFieldOrder = ['reason'] as const;
export type CancelBookingField = (typeof cancelBookingFieldOrder)[number];

/** Why `cancelBookingInputSchema` refuses the cancellation the dialog sends: it needs its reason. */
export function cancelBookingFieldErrors(input: CancelBookingInput): FieldErrors<CancelBookingField> {
  return zodFieldErrors(cancelBookingInputSchema.safeParse(input).error, cancelBookingFieldOrder, {
    reason: textFieldCopy({ key: 'Nhập lý do hủy đặt phòng.' }),
  });
}

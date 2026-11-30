import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { closeGuestRequestInputSchema, type CloseGuestRequestInput } from './input';

/** Closing a guest request asks only for the reason. */
export const closeGuestRequestFieldOrder = ['reason'] as const;
export type CloseGuestRequestField = (typeof closeGuestRequestFieldOrder)[number];

/** Why `closeGuestRequestInputSchema` refuses the close: reception must say why (TASK_REASON_REQUIRED). */
export function closeGuestRequestFieldErrors(input: CloseGuestRequestInput): FieldErrors<CloseGuestRequestField> {
  return zodFieldErrors(closeGuestRequestInputSchema.safeParse(input).error, closeGuestRequestFieldOrder, {
    reason: textFieldCopy({ key: 'Nhập lý do hủy yêu cầu của khách.' }),
  });
}

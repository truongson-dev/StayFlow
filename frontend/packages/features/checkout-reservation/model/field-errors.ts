import type { ZodError } from 'zod';
import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';

/** The checkout dialog's fields, in visual order. */
export const checkoutReservationFieldOrder = [
  'reviewChoice',
  'lines',
  'reviewNote',
  'lateChoice',
  'keyReturned',
] as const;
export type CheckoutReservationField = (typeof checkoutReservationFieldOrder)[number];

/** The dialog field that shows a refusal of `checkoutReservationInputSchema` at `path`. */
function fieldAt(path: readonly PropertyKey[]): CheckoutReservationField | undefined {
  const [key] = path;
  if (key === 'extras') return 'lines';
  if (key === 'applyLateSurcharge') return 'lateChoice';
  return checkoutReservationFieldOrder.find((field) => field === key);
}

/**
 * Why the dialog's current step cannot go on. `error` is the refusal of `checkoutReservationInputSchema` for the
 * request it would send; the rest are the step's own questions: the fee decision of a review the desk may answer
 * (`feeUndecided`) and its lines (`linesInvalid`), the late surcharge choice, and the returned key on the last step.
 * The inspection step (`asking: false`) asks nothing.
 */
export function checkoutReservationFieldErrors(input: {
  error: ZodError | null | undefined;
  asking: boolean;
  feeUndecided: boolean;
  linesInvalid: boolean;
  lateUndecided: boolean;
  keyMissing: boolean;
}): FieldErrors<CheckoutReservationField> {
  if (!input.asking) return {};
  const lines = { key: 'Nhập đủ mô tả, số lượng và đơn giá hợp lệ cho từng khoản phí.' };
  const errors: FieldErrors<CheckoutReservationField> = {
    ...(input.feeUndecided
      ? { reviewChoice: { key: 'Chọn có phí phát sinh hoặc không có phí.' } }
      : input.linesInvalid
        ? { lines }
        : {}),
    ...(input.lateUndecided ? { lateChoice: { key: 'Chọn tính hoặc miễn phụ thu trả muộn.' } } : {}),
    ...(input.keyMissing ? { keyReturned: { key: 'Xác nhận đã nhận lại chìa khóa để hoàn tất.' } } : {}),
  };
  const refused = zodFieldErrors(
    input.error,
    checkoutReservationFieldOrder,
    {
      reviewChoice: { key: 'Chọn có phí phát sinh hoặc không có phí.' },
      lines,
      reviewNote: textFieldCopy({ key: 'Nhập ghi chú.' }),
      lateChoice: { key: 'Chọn tính hoặc miễn phụ thu trả muộn.' },
      keyReturned: { key: 'Xác nhận đã nhận lại chìa khóa để hoàn tất.' },
    },
    fieldAt,
  );
  return { ...refused, ...errors };
}

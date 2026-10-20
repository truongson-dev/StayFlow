import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { adjustFolioInputSchema } from './input';

/** Adjustment form fields in visual order. */
export const adjustmentFieldOrder = ['amount', 'reason'] as const;
export type AdjustmentField = (typeof adjustmentFieldOrder)[number];

/**
 * Why `adjustFolioInputSchema` refuses the line the dialog sends, by field: a whole, non-zero amount (null when the
 * typed text is not a whole amount) and a reason. The dialog gives the amount its sign, so the desk types it positive.
 */
export function adjustmentFieldErrors(input: {
  folioId: string;
  amount: number | null;
  reason: string;
}): FieldErrors<AdjustmentField> {
  return zodFieldErrors(adjustFolioInputSchema.safeParse(input).error, adjustmentFieldOrder, {
    amount: { key: 'Nhập số tiền lớn hơn 0 (VND).' },
    reason: textFieldCopy({ key: 'Nhập nội dung.' }),
  });
}

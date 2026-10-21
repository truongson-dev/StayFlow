import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { settleDebtInputSchema } from './settle-debt';

/** Debt settlement fields in visual order (method always holds a choice; reference and note are optional). */
export const settleDebtFieldOrder = ['amount', 'reference', 'note'] as const;
export type SettleDebtField = (typeof settleDebtFieldOrder)[number];

const tooLong = textFieldCopy({ key: 'Tối đa {0} ký tự.' });

/**
 * Why `settleDebtInputSchema` refuses a settlement, by field, plus the balance it may not exceed (`remaining`, which
 * the schema cannot know). `amount` is the parsed amount text (null when unreadable); a blank reference or note is
 * left out, as the dialog sends it.
 */
export function settleDebtFieldErrors(input: {
  amountText: string;
  amount: number | null;
  remaining: number;
  reference?: string;
  note?: string;
}): FieldErrors<SettleDebtField> {
  const request = {
    amount: input.amount,
    ...(input.reference?.trim() ? { reference: input.reference } : {}),
    ...(input.note?.trim() ? { note: input.note } : {}),
  };
  const errors = zodFieldErrors(
    settleDebtInputSchema.pick({ amount: true, reference: true, note: true }).safeParse(request).error,
    settleDebtFieldOrder,
    {
      amount: () =>
        input.amount === null && !input.amountText.trim()
          ? { key: 'Nhập số tiền thanh toán.' }
          : { key: 'Số tiền không hợp lệ. Nhập số nguyên lớn hơn 0 (VND).' },
      reference: tooLong,
      note: tooLong,
    },
  );
  if (input.amount !== null && input.amount > input.remaining)
    errors.amount ??= { key: 'Số tiền vượt số còn lại. Nhập số không lớn hơn số còn lại của khoản nợ.' };
  return errors;
}

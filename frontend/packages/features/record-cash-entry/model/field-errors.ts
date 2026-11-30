import type { FieldErrors } from '@repo/shared/lib';

/** Manual cash entry fields in visual order (type, group and method always hold a choice). */
export const cashEntryFieldOrder = ['amount'] as const;
export type CashEntryField = (typeof cashEntryFieldOrder)[number];

/** Problems of a manual cash entry: `amount` is the parsed amount text (null when unreadable). */
export function cashEntryFieldErrors(input: {
  amountText: string;
  amount: number | null;
}): FieldErrors<CashEntryField> {
  if (input.amount && input.amount >= 1) return {};
  return {
    amount: input.amountText.trim()
      ? { key: 'Số tiền không hợp lệ. Nhập số nguyên lớn hơn 0 (VND).' }
      : { key: 'Nhập số tiền của phiếu.' },
  };
}

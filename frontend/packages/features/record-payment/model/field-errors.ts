import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { recordPaymentBodySchema } from './input';

/** Payment form fields in visual order; the method always has a value and the reference input stops at its limit. */
export const paymentFieldOrder = ['amount', 'note'] as const;
export type PaymentField = (typeof paymentFieldOrder)[number];

/**
 * Why `recordPaymentBodySchema` refuses a payment draft, by field. `amount` is the parsed money value, null when the
 * text does not parse; `note` is the optional note as typed (blank is left out).
 */
export function paymentFieldErrors(input: { amount: number | null; note?: string }): FieldErrors<PaymentField> {
  const note = input.note?.trim();
  return zodFieldErrors(
    recordPaymentBodySchema
      .pick({ amount: true, note: true })
      .safeParse({ amount: input.amount, ...(note ? { note } : {}) }).error,
    paymentFieldOrder,
    {
      amount: { key: 'Nhập số tiền nguyên lớn hơn 0 (VND).' },
      note: textFieldCopy({ key: 'Tối đa {0} ký tự.' }),
    },
  );
}

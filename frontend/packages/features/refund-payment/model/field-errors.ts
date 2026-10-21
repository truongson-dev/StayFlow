import type { FieldErrors } from '@repo/shared/lib';

/** Refund form fields in visual order. */
export const refundFieldOrder = ['source', 'amount', 'reason'] as const;
export type RefundField = (typeof refundFieldOrder)[number];

/**
 * Problems of a refund draft: a whole amount above 0 and at most `maximum`, and a reason. `source` is checked only
 * when the form asks for one (the booking refund panel); `amount` is null when the text does not parse.
 */
export function refundFieldErrors(input: {
  source?: string;
  amount: number | null;
  maximum: number;
  reason: string;
}): FieldErrors<RefundField> {
  const errors: FieldErrors<RefundField> = {};
  if (input.source !== undefined && !input.source) errors.source = { key: 'Chọn nguồn hoàn tiền.' };
  if (input.amount === null || input.amount <= 0) errors.amount = { key: 'Nhập số tiền nguyên lớn hơn 0 (VND).' };
  else if (input.amount > input.maximum)
    errors.amount = { key: 'Số tiền hoàn vượt mức có thể hoàn. Nhập số không lớn hơn mức tối đa.' };
  if (!input.reason.trim()) errors.reason = { key: 'Nhập lý do hoàn tiền.' };
  return errors;
}

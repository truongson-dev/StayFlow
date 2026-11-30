import type { FieldErrors } from '@repo/shared/lib';

/** Void cash entry dialog fields in visual order. */
export const voidCashEntryFieldOrder = ['reason'] as const;
export type VoidCashEntryField = (typeof voidCashEntryFieldOrder)[number];

/** A voided entry keeps its reason in the cash book, so the reason is required. */
export function voidCashEntryFieldErrors(input: { reason: string }): FieldErrors<VoidCashEntryField> {
  return input.reason.trim() ? {} : { reason: { key: 'Nhập lý do hủy phiếu.' } };
}

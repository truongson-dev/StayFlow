import type { VoucherType } from '@repo/entities/pricing';
import { apiErrorCode, apiErrorField } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { voucherCodeSchema, voucherTermsSchema } from './voucher-input';

/** Voucher editor fields in visual order; `validTo` is the validity range. */
export const voucherFieldOrder = ['code', 'value', 'maxDiscount', 'minSpend', 'quota', 'validTo'] as const;
export type VoucherField = (typeof voucherFieldOrder)[number];

const amount: Message = { key: 'Nhập số tiền nguyên, không âm (VND).' };
const codeRule: Message = {
  key: 'Mã 2–40 ký tự: A–Z, 0–9, - hoặc _, bắt đầu bằng chữ hoặc số. Để trống để hệ thống tự tạo.',
};
const copy = (type: VoucherType): Readonly<Record<VoucherField, Message>> => ({
  code: codeRule,
  value:
    type === 'PERCENT'
      ? { key: 'Nhập phần trăm nguyên từ 1 đến 100.' }
      : { key: 'Nhập số tiền giảm nguyên, từ 1 VND trở lên.' },
  maxDiscount: amount,
  minSpend: amount,
  quota: { key: 'Nhập số lượt nguyên, không âm.' },
  validTo: { key: 'Ngày kết thúc phải từ ngày bắt đầu trở đi.' },
});

/**
 * Problems of a voucher draft. `code` is null when the code is fixed (editing). `terms` carries NaN for an amount
 * that does not parse, so it is refused like any out-of-range value.
 */
export function voucherFieldErrors({
  code,
  terms,
}: {
  code: string | null;
  terms: { type: VoucherType } & Record<string, unknown>;
}): FieldErrors<VoucherField> {
  const wording = copy(terms.type);
  const errors: FieldErrors<VoucherField> = {
    // The code schema refines the whole string, so its issue has no path of its own.
    ...(code === null || voucherCodeSchema.safeParse(code).success ? {} : { code: codeRule }),
    // The validity range is one field: its start is fixed there too. The type and the active switch are fixed choices.
    ...zodFieldErrors(voucherTermsSchema.safeParse(terms).error, voucherFieldOrder, wording, (path) =>
      path[0] === 'validFrom' ? 'validTo' : voucherFieldOrder.find((field) => field === path[0]),
    ),
  };
  // Zod runs the cross-field refinements only once every field parses; check them here so every problem shows at
  // once instead of one appearing after another is fixed.
  const value = terms.value;
  if (!errors.value && terms.type === 'PERCENT' && typeof value === 'number' && value > 100)
    errors.value = wording.value;
  const from = typeof terms.validFrom === 'string' ? Date.parse(terms.validFrom) : Number.NaN;
  const to = typeof terms.validTo === 'string' ? Date.parse(terms.validTo) : Number.NaN;
  if (!errors.validTo && to < from) errors.validTo = wording.validTo;
  return Object.fromEntries(voucherFieldOrder.flatMap((field) => (errors[field] ? [[field, errors[field]]] : [])));
}

/** The field a refused save names: a code already in use, or the field the backend reports. */
export function voucherServerField(error: unknown): VoucherField | undefined {
  if (apiErrorCode(error) === 'PRICING_VOUCHER_CODE_TAKEN') return 'code';
  const field = apiErrorField(error);
  if (field === 'validFrom') return 'validTo';
  return voucherFieldOrder.find((name) => name === field);
}

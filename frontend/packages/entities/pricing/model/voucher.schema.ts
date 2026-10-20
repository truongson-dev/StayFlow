import { z } from 'zod';

// Source: backend/src/main/kotlin/com/diid/stayflow/pricing/adapter/inbound/web/response/PricingResponses.kt
// Rules: pricing/domain/model/Voucher.kt
export const voucherTypeSchema = z.enum(['PERCENT', 'FIXED']);
/** Upper-case letters, digits, `_` and `-`, 2 to 40 characters (`Voucher.CODE`). */
export const VOUCHER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,39}$/;

/** `value` is a percent for PERCENT and whole dong for FIXED; `version` guards every edit. */
export const voucherSchema = z.object({
  id: z.string(),
  code: z.string(),
  type: voucherTypeSchema,
  value: z.number().int(),
  maxDiscount: z.number().int(),
  minSpend: z.number().int(),
  validFrom: z.iso.datetime({ offset: true }).nullable(),
  validTo: z.iso.datetime({ offset: true }).nullable(),
  quota: z.number().int(),
  usedCount: z.number().int(),
  isActive: z.boolean(),
  version: z.number().int(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const voucherPageSchema = z.object({
  items: z.array(voucherSchema),
  page: z.number().int().min(0),
  size: z.number().int().min(1),
  hasNext: z.boolean(),
});

export type VoucherType = z.infer<typeof voucherTypeSchema>;
export type Voucher = z.infer<typeof voucherSchema>;

/** What a booking gets from the voucher at [now], in the order the backend checks it when applying the code. */
export type VoucherState = 'PAUSED' | 'NOT_STARTED' | 'EXPIRED' | 'USED_UP' | 'ACTIVE';
export function voucherState(
  voucher: Pick<Voucher, 'isActive' | 'validFrom' | 'validTo' | 'quota' | 'usedCount'>,
  now: number,
): VoucherState {
  if (!voucher.isActive) return 'PAUSED';
  if (voucher.validFrom && now < Date.parse(voucher.validFrom)) return 'NOT_STARTED';
  if (voucher.validTo && now > Date.parse(voucher.validTo)) return 'EXPIRED';
  if (voucher.quota > 0 && voucher.usedCount >= voucher.quota) return 'USED_UP';
  return 'ACTIVE';
}

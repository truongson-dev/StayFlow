import { z } from 'zod';
import { MAX_PRICING_AMOUNT, VOUCHER_CODE_PATTERN, voucherTypeSchema } from '@repo/entities/pricing';

// Source: pricing/adapter/inbound/web/request/PricingRequests.kt (Create/UpdateVoucherRequest) and
// pricing/domain/model/Voucher.kt: value ≥ 1 (PERCENT ≤ 100); maxDiscount 0 = no cap; quota 0 = unlimited.
const amount = z.number().int().min(0).max(MAX_PRICING_AMOUNT);
export const voucherTermsSchema = z
  .object({
    type: voucherTypeSchema,
    value: z.number().int().min(1).max(MAX_PRICING_AMOUNT),
    maxDiscount: amount,
    minSpend: amount,
    /** ISO instants; null leaves the voucher open on that side. */
    validFrom: z.iso.datetime({ offset: true }).nullable(),
    validTo: z.iso.datetime({ offset: true }).nullable(),
    quota: z.number().int().min(0).max(2147483647),
    isActive: z.boolean(),
  })
  .refine((terms) => terms.type !== 'PERCENT' || terms.value <= 100, { path: ['value'], message: 'Percent over 100' })
  .refine((terms) => !terms.validFrom || !terms.validTo || Date.parse(terms.validTo) >= Date.parse(terms.validFrom), {
    path: ['validTo'],
    message: 'validTo before validFrom',
  });
export type VoucherTerms = z.infer<typeof voucherTermsSchema>;

/** Blank asks the backend to generate `V<YY>-<NNNN>`; otherwise stored upper-case. */
export const voucherCodeSchema = z
  .string()
  .transform((value) => value.trim().toUpperCase())
  .refine((code) => code === '' || VOUCHER_CODE_PATTERN.test(code), 'Invalid voucher code');

import { expect, it } from 'vitest';
import { voucherSchema, voucherState } from './voucher.schema';

// Shape of backend pricing VoucherResponse.
const voucher = voucherSchema.parse({
  id: 'v1',
  code: 'SALE10',
  type: 'PERCENT',
  value: 10,
  maxDiscount: 100000,
  minSpend: 0,
  validFrom: '2026-09-01T00:00:00+07:00',
  validTo: '2026-09-30T23:59:59+07:00',
  quota: 5,
  usedCount: 1,
  isActive: true,
  version: 0,
  createdAt: '2026-08-30T00:00:00Z',
  updatedAt: '2026-08-30T00:00:00Z',
});

it('follows the backend order: paused, not started, expired, used up, else active', () => {
  const at = (instant: string) => Date.parse(instant);
  expect(voucherState(voucher, at('2026-09-15T00:00:00Z'))).toBe('ACTIVE');
  expect(voucherState(voucher, at('2026-08-31T16:59:59Z'))).toBe('NOT_STARTED');
  expect(voucherState(voucher, at('2026-09-30T16:59:59Z'))).toBe('ACTIVE');
  expect(voucherState(voucher, at('2026-09-30T17:00:00Z'))).toBe('EXPIRED');
  expect(voucherState({ ...voucher, isActive: false }, at('2026-10-15T00:00:00Z'))).toBe('PAUSED');
  expect(voucherState({ ...voucher, usedCount: 5 }, at('2026-09-15T00:00:00Z'))).toBe('USED_UP');
  expect(voucherState({ ...voucher, quota: 0, usedCount: 99, validFrom: null, validTo: null }, 0)).toBe('ACTIVE');
});

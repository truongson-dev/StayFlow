import { describe, expect, it } from 'vitest';
import { parseVoucherValue, voucherDays, voucherValidity } from './pricing-form';

describe('pricing form', () => {
  it('turns hotel business days into an inclusive validity window and back', () => {
    const validity = voucherValidity({ start: '2026-10-01', end: '2026-10-31' }, 'Asia/Ho_Chi_Minh');
    expect(validity).toEqual({ validFrom: '2026-09-30T17:00:00.000Z', validTo: '2026-10-31T16:59:59.999Z' });
    expect(voucherDays(validity.validFrom, validity.validTo, 'Asia/Ho_Chi_Minh')).toEqual({
      start: '2026-10-01',
      end: '2026-10-31',
    });
    expect(voucherValidity(null, 'Asia/Ho_Chi_Minh')).toEqual({ validFrom: null, validTo: null });
    expect(voucherDays('2026-09-30T17:00:00Z', null, 'Asia/Ho_Chi_Minh')).toBeNull();
  });
});

describe('voucher numeric input', () => {
  it.each(['2.5', '2,5', '1.0', '1,000', '1e1', '-5', '', '0', '101'])(
    'rejects ambiguous or invalid percent %s without changing its meaning',
    (text) => {
      expect(parseVoucherValue(text, 'PERCENT')).toBeNull();
    },
  );
  it('accepts whole percents and preserves grouped VND amounts separately', () => {
    expect(parseVoucherValue(' 25 ', 'PERCENT')).toBe(25);
    expect(parseVoucherValue('100', 'PERCENT')).toBe(100);
    expect(parseVoucherValue('1.500.000', 'FIXED')).toBe(1500000);
    expect(parseVoucherValue('1,500,000', 'FIXED')).toBe(1500000);
  });
});

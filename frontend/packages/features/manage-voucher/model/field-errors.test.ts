import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { voucherFieldErrors, voucherServerField } from './field-errors';

const terms = {
  type: 'PERCENT' as const,
  value: 10,
  maxDiscount: 0,
  minSpend: 0,
  validFrom: null,
  validTo: null,
  quota: 0,
  isActive: true,
};

describe('voucher field errors', () => {
  it('accepts a blank code (generated) and valid terms', () => {
    expect(voucherFieldErrors({ code: '', terms })).toEqual({});
    expect(voucherFieldErrors({ code: 'he2026', terms })).toEqual({});
    expect(voucherFieldErrors({ code: null, terms })).toEqual({});
  });

  it('explains the code rule and the value range of the chosen type', () => {
    const errors = voucherFieldErrors({ code: '-X', terms: { ...terms, value: 120, maxDiscount: Number.NaN } });
    expect(Object.keys(errors)).toEqual(['code', 'value', 'maxDiscount']);
    expect(errors.code?.key).toContain('2–40 ký tự');
    expect(errors.value).toEqual({ key: 'Nhập phần trăm nguyên từ 1 đến 100.' });
    expect(voucherFieldErrors({ code: null, terms: { ...terms, type: 'FIXED', value: Number.NaN } }).value).toEqual({
      key: 'Nhập số tiền giảm nguyên, từ 1 VND trở lên.',
    });
  });

  it('refuses a validity that ends before it starts', () => {
    const range = { validFrom: '2026-10-10T00:00:00+07:00', validTo: '2026-10-01T00:00:00+07:00' };
    expect(Object.keys(voucherFieldErrors({ code: null, terms: { ...terms, ...range } }))).toEqual(['validTo']);
  });

  it('puts a taken code on the code field', () => {
    const http = (code: string, params?: Record<string, string>) =>
      new ApiRequestError({ kind: 'http', status: 409, message: 'x', code, params });
    expect(voucherServerField(http('PRICING_VOUCHER_CODE_TAKEN', { code: 'HE2026' }))).toBe('code');
    expect(voucherServerField(http('INVALID_INPUT', { field: 'validFrom' }))).toBe('validTo');
    expect(voucherServerField(http('PRICING_VOUCHER_STALE'))).toBeUndefined();
  });

  it('places every schema refusal of the editor on a field', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const drafts = [
      { ...terms, value: 0 },
      { ...terms, value: 101 },
      { ...terms, maxDiscount: Number.NaN },
      { ...terms, minSpend: -1 },
      { ...terms, quota: 1.5 },
      { ...terms, validFrom: 'soon' },
      { ...terms, validFrom: '2026-10-10T00:00:00+07:00', validTo: '2026-10-01T00:00:00+07:00' },
    ];
    for (const draft of drafts)
      expect(Object.keys(voucherFieldErrors({ code: null, terms: draft })).length).toBeGreaterThan(0);
    expect(voucherFieldErrors({ code: null, terms: { ...terms, validFrom: 'soon' } }).validTo).toEqual({
      key: 'Ngày kết thúc phải từ ngày bắt đầu trở đi.',
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

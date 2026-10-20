import { describe, expect, it, vi } from 'vitest';
import { settleDebtFieldErrors } from './field-errors';

describe('settle debt field errors', () => {
  it('accepts an amount up to what remains', () => {
    expect(settleDebtFieldErrors({ amountText: '500', amount: 500, remaining: 500 })).toEqual({});
  });

  it('asks for an amount, explains an unusable one and refuses more than remains', () => {
    expect(settleDebtFieldErrors({ amountText: '', amount: null, remaining: 500 }).amount).toEqual({
      key: 'Nhập số tiền thanh toán.',
    });
    expect(settleDebtFieldErrors({ amountText: '0', amount: 0, remaining: 500 }).amount).toEqual({
      key: 'Số tiền không hợp lệ. Nhập số nguyên lớn hơn 0 (VND).',
    });
    expect(settleDebtFieldErrors({ amountText: '501', amount: 501, remaining: 500 }).amount).toEqual({
      key: 'Số tiền vượt số còn lại. Nhập số không lớn hơn số còn lại của khoản nợ.',
    });
  });

  it('names the reference and note limits the request schema refuses, and leaves blank ones out', () => {
    const base = { amountText: '500', amount: 500, remaining: 500 };
    expect(settleDebtFieldErrors({ ...base, reference: ' ', note: ' ' })).toEqual({});
    expect(settleDebtFieldErrors({ ...base, reference: 'r'.repeat(121), note: 'n'.repeat(501) })).toEqual({
      reference: { key: 'Tối đa {0} ký tự.', values: [120] },
      note: { key: 'Tối đa {0} ký tự.', values: [500] },
    });
  });

  it('places every schema refusal of the dialog input on a field', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const input of [
      { amountText: 'x', amount: null, remaining: 5 },
      { amountText: '0', amount: 0, remaining: 5 },
      { amountText: '1', amount: 1, remaining: 5, reference: 'r'.repeat(121) },
      { amountText: '1', amount: 1, remaining: 5, note: 'n'.repeat(501) },
    ])
      expect(Object.keys(settleDebtFieldErrors(input)).length).toBeGreaterThan(0);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

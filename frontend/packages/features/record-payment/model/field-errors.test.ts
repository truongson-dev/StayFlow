import { expect, it, vi } from 'vitest';
import { paymentFieldErrors } from './field-errors';

it('accepts a positive amount and explains a missing, zero or unreadable one', () => {
  expect(paymentFieldErrors({ amount: 100000 })).toEqual({});
  for (const amount of [null, 0, -5])
    expect(paymentFieldErrors({ amount })).toEqual({ amount: { key: 'Nhập số tiền nguyên lớn hơn 0 (VND).' } });
});

it('leaves a blank note out and names the note limit the request schema refuses', () => {
  expect(paymentFieldErrors({ amount: 1, note: '   ' })).toEqual({});
  expect(paymentFieldErrors({ amount: 1, note: 'x'.repeat(500) })).toEqual({});
  expect(paymentFieldErrors({ amount: 1, note: 'x'.repeat(501) })).toEqual({
    note: { key: 'Tối đa {0} ký tự.', values: [500] },
  });
});

it('places every schema refusal of the form input on a field', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const input of [{ amount: null }, { amount: 1.5 }, { amount: 0, note: 'x'.repeat(501) }])
    expect(Object.keys(paymentFieldErrors(input)).length).toBeGreaterThan(0);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

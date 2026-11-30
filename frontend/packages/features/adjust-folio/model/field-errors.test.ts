import { expect, it } from 'vitest';
import { adjustmentFieldErrors } from './field-errors';
import { adjustFolioInputSchema } from './input';

const valid = { folioId: 'folio', amount: -2000, reason: 'Giảm giá' };

it('accepts a signed non-zero amount with a reason', () => {
  expect(adjustmentFieldErrors(valid)).toEqual({});
});

it('words each refusal of the schema on its field', () => {
  expect(adjustmentFieldErrors({ ...valid, amount: 0, reason: '  ' })).toEqual({
    amount: { key: 'Nhập số tiền lớn hơn 0 (VND).' },
    reason: { key: 'Nhập nội dung.' },
  });
  expect(Object.keys(adjustmentFieldErrors({ ...valid, amount: null }))).toEqual(['amount']);
  expect(adjustmentFieldErrors({ ...valid, reason: 'x'.repeat(301) })).toEqual({
    reason: { key: 'Tối đa {0} ký tự.', values: [300] },
  });
});

it('never lets the schema refuse the form input without a field error', () => {
  for (const input of [
    { ...valid, amount: 0 },
    { ...valid, amount: null },
    { ...valid, reason: '' },
    { ...valid, reason: 'x'.repeat(301) },
  ]) {
    expect(adjustFolioInputSchema.safeParse(input).success).toBe(false);
    expect(Object.keys(adjustmentFieldErrors(input)).length).toBeGreaterThan(0);
  }
});

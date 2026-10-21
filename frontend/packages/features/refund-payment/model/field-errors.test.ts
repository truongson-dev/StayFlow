import { expect, it } from 'vitest';
import { refundFieldErrors } from './field-errors';

it('accepts a refund within the maximum with a reason', () => {
  expect(refundFieldErrors({ amount: 500, maximum: 500, reason: 'Khách đổi ý' })).toEqual({});
});

it('checks the source only when asked and reports every field in order', () => {
  const errors = refundFieldErrors({ source: '', amount: null, maximum: 500, reason: ' ' });
  expect(Object.keys(errors)).toEqual(['source', 'amount', 'reason']);
  expect(errors.source).toEqual({ key: 'Chọn nguồn hoàn tiền.' });
  expect(errors.reason).toEqual({ key: 'Nhập lý do hoàn tiền.' });
  expect(refundFieldErrors({ amount: 501, maximum: 500, reason: 'x' })).toEqual({
    amount: { key: 'Số tiền hoàn vượt mức có thể hoàn. Nhập số không lớn hơn mức tối đa.' },
  });
});

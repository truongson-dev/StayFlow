import { describe, expect, it } from 'vitest';
import { cashEntryFieldErrors } from './field-errors';

describe('cash entry field errors', () => {
  it('accepts a positive whole amount', () => {
    expect(cashEntryFieldErrors({ amountText: '50000', amount: 50000 })).toEqual({});
  });

  it('asks for a missing amount and explains an unusable one', () => {
    expect(cashEntryFieldErrors({ amountText: '', amount: null }).amount).toEqual({ key: 'Nhập số tiền của phiếu.' });
    for (const amount of [null, 0])
      expect(cashEntryFieldErrors({ amountText: 'x', amount }).amount).toEqual({
        key: 'Số tiền không hợp lệ. Nhập số nguyên lớn hơn 0 (VND).',
      });
  });
});

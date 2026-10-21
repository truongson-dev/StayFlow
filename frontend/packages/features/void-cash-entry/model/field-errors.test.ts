import { describe, expect, it } from 'vitest';
import { voidCashEntryFieldErrors } from './field-errors';

describe('void cash entry field errors', () => {
  it('requires a reason that is not blank', () => {
    expect(voidCashEntryFieldErrors({ reason: ' ' })).toEqual({ reason: { key: 'Nhập lý do hủy phiếu.' } });
    expect(voidCashEntryFieldErrors({ reason: 'Ghi nhầm' })).toEqual({});
  });
});

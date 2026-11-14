import { describe, expect, it } from 'vitest';
import { arrivalSuccessDoneLabel } from './done-label';

describe('the action after handing a guest their stay QR', () => {
  it('keeps a declared group together until every guest has a stay', () => {
    expect(arrivalSuccessDoneLabel('AB12CD', true)).toBe('Nhận khách tiếp theo');
    expect(arrivalSuccessDoneLabel('AB12CD', false)).toBe('Xem trạng thái đoàn');
  });

  it('keeps the existing destination for a guest typed at reception', () => {
    expect(arrivalSuccessDoneLabel(null, false)).toBeNull();
  });
});

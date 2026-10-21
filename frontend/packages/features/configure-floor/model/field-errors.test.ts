import { describe, expect, it } from 'vitest';
import { floorFieldErrors } from './field-errors';

describe('floorFieldErrors', () => {
  it('asks for a code and a name', () => {
    expect(floorFieldErrors({ code: ' ', name: '', sortOrder: 1 }, [])).toEqual({
      code: { key: 'Nhập mã tầng, ví dụ T3.' },
      name: { key: 'Nhập tên tầng, ví dụ Tầng 3.' },
    });
  });

  it('refuses a code another item already uses', () => {
    expect(floorFieldErrors({ code: ' T3 ', name: 'Tầng 3', sortOrder: 3 }, ['T3']).code).toEqual({
      key: 'Mã này đã được dùng, kể cả ở tầng đã ngừng sử dụng. Hãy chọn mã khác.',
    });
  });

  it('accepts a new code', () => {
    expect(floorFieldErrors({ code: 'T4', name: 'Tầng 4', sortOrder: 4 }, ['T3'])).toEqual({});
  });
});

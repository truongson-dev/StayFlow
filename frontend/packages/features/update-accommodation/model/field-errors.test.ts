import { describe, expect, it } from 'vitest';
import { accommodationDetailsFieldErrors, accommodationFieldErrors } from './field-errors';

describe('accommodationFieldErrors', () => {
  it('asks for a name and a code', () => {
    expect(accommodationFieldErrors({ name: ' ', code: '' })).toEqual({
      name: { key: 'Nhập tên khách sạn.' },
      code: { key: 'Nhập mã khách sạn.' },
    });
  });

  it('accepts a named hotel with a code', () => {
    expect(accommodationFieldErrors({ name: 'Biển Xanh', code: 'BX' })).toEqual({});
  });
});

describe('accommodationDetailsFieldErrors', () => {
  it('also asks for the type when it is typed in', () => {
    expect(accommodationDetailsFieldErrors({ name: 'Biển Xanh', code: 'BX', type: ' ' })).toEqual({
      type: { key: 'Nhập loại hình khách sạn.' },
    });
    expect(accommodationDetailsFieldErrors({ name: 'Biển Xanh', code: 'BX', type: 'HOTEL' })).toEqual({});
  });
});

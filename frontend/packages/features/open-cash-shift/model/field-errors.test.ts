import { expect, it, vi } from 'vitest';
import { openCashShiftFieldErrors } from './field-errors';

it('asks for the opening float', () => {
  expect(openCashShiftFieldErrors({ openingCash: '' })).toEqual({
    openingCash: { key: 'Nhập số tiền đầu ca trong ngăn kéo.' },
  });
  expect(openCashShiftFieldErrors({ openingCash: '500000' })).toEqual({});
  expect(openCashShiftFieldErrors({ openingCash: '0' })).toEqual({});
});

it('places every schema refusal of the typed float on the field', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const openingCash of ['', 'abc', '-5', '1,5x'])
    expect(openCashShiftFieldErrors({ openingCash }).openingCash).toEqual({
      key: 'Nhập số tiền đầu ca trong ngăn kéo.',
    });
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

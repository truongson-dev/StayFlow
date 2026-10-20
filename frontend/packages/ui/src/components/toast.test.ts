import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { toastText } from './toast';

describe('toast text', () => {
  it('reads adjacent text as written, with no space before a colon (R7-console-07)', () => {
    expect(toastText(['Mục đích lưu trú', ': ', 'Vui lòng chọn một mục.'])).toBe(
      'Mục đích lưu trú: Vui lòng chọn một mục.',
    );
    expect(toastText(['Lỗi', ' ', 'Thử lại.'])).toBe('Lỗi Thử lại.');
    expect(toastText([1, ' phòng'])).toBe('1 phòng');
  });

  it('keeps separate elements apart and drops empty children', () => {
    expect(toastText([createElement('b', null, 'Một'), createElement('span', null, 'Hai'), null, false])).toBe(
      'Một Hai',
    );
    expect(toastText(['  Có   ', createElement('b', null, 'khoảng'), '  trắng '])).toBe('Có khoảng trắng');
  });
});

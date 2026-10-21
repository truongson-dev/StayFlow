import { expect, it } from 'vitest';
import { createTaskFieldErrors } from './field-errors';

it('names the missing group, description and refused attachments', () => {
  expect(Object.keys(createTaskFieldErrors({ category: null, content: ' ', roomId: null }, false))).toEqual([
    'category',
    'content',
    'files',
  ]);
  expect(createTaskFieldErrors({ category: 'maintenance', content: 'x'.repeat(10001) }, true)).toEqual({
    content: { key: 'Mô tả tối đa 10000 ký tự.' },
  });
});

it('accepts a complete draft', () => {
  expect(createTaskFieldErrors({ category: 'maintenance', content: 'Thay bóng đèn', roomId: null }, true)).toEqual({});
});

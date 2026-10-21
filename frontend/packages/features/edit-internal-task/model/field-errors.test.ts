import { expect, it } from 'vitest';
import { editInternalTaskFieldErrors } from './field-errors';
import { editInternalTaskSchema } from './input';

it('asks for content and refuses oversized or unsupported files', () => {
  expect(editInternalTaskFieldErrors({ content: ' ', files: [{ mediaType: 'application/zip', size: 10 }] })).toEqual({
    content: { key: 'Nhập nội dung yêu cầu.' },
    files: { key: 'Chọn ảnh tối đa 10 MB hoặc video tối đa 50 MB.' },
  });
  expect(
    editInternalTaskFieldErrors({ content: 'Sửa vòi nước', files: [{ mediaType: 'image/png', size: 10 }] }),
  ).toEqual({});
});

it('caps the content at the schema limit', () => {
  expect(editInternalTaskFieldErrors({ content: 'x'.repeat(10001), files: [] })).toEqual({
    content: { key: 'Nội dung tối đa 10000 ký tự.' },
  });
});

it('never lets the save refuse the typed edit without a field error', () => {
  const changes = { expectedUpdatedAt: '2026-10-29T04:00:00Z', retainedAttachmentIds: [] };
  for (const content of ['', '  ', 'x'.repeat(10001)]) {
    expect(editInternalTaskSchema.safeParse({ ...changes, content }).success).toBe(false);
    expect(Object.keys(editInternalTaskFieldErrors({ content, files: [] }))).toEqual(['content']);
  }
  expect(
    Object.keys(editInternalTaskFieldErrors({ content: 'x', files: [{ mediaType: 'image/png', size: 0 }] })),
  ).toEqual(['files']);
});

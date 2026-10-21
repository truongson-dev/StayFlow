import { describe, expect, it } from 'vitest';
import { adminTemplateFieldErrors } from './field-errors';

const template = {
  code: 'FRONT_DESK',
  name: 'Lễ tân',
  description: '',
  active: true,
  permissionCodes: ['booking.read'],
  expectedRevision: null,
};

describe('adminTemplateFieldErrors', () => {
  it('accepts a complete template', () => {
    expect(adminTemplateFieldErrors(template)).toEqual({});
  });

  it('words a bad code, a missing name and too many permissions', () => {
    expect(
      adminTemplateFieldErrors({
        ...template,
        code: 'front',
        name: ' ',
        permissionCodes: Array.from({ length: 101 }, (_, index) => `p${index}`),
      }),
    ).toEqual({
      code: { key: 'Mã mẫu gồm 2–64 ký tự: bắt đầu bằng chữ in hoa, sau đó chữ in hoa, số hoặc dấu gạch dưới.' },
      name: { key: 'Nhập tên mẫu.' },
      permissionCodes: { key: 'Chọn tối đa 100 quyền cho một mẫu.' },
    });
  });
});

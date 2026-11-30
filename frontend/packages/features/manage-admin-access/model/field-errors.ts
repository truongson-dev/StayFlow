import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { adminTemplateInputSchema } from './actions';

/** Permission template editor fields in visual order. */
export const adminTemplateFieldOrder = ['code', 'name', 'description', 'permissionCodes'] as const;
export type AdminTemplateField = (typeof adminTemplateFieldOrder)[number];

export const adminTemplateFieldCopy: FieldErrorCopy<AdminTemplateField> = {
  code: { key: 'Mã mẫu gồm 2–64 ký tự: bắt đầu bằng chữ in hoa, sau đó chữ in hoa, số hoặc dấu gạch dưới.' },
  name: (issue) => (issue.code === 'too_big' ? { key: 'Tên mẫu tối đa 160 ký tự.' } : { key: 'Nhập tên mẫu.' }),
  description: { key: 'Mô tả tối đa 2000 ký tự.' },
  permissionCodes: { key: 'Chọn tối đa 100 quyền cho một mẫu.' },
};

/** Problems of a permission template draft. */
export function adminTemplateFieldErrors(input: unknown): FieldErrors<AdminTemplateField> {
  return zodFieldErrors(
    adminTemplateInputSchema.safeParse(input).error,
    adminTemplateFieldOrder,
    adminTemplateFieldCopy,
  );
}

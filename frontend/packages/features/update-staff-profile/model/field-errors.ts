import { loginEmailFieldError } from '@repo/entities/session';
import { apiErrorCode, apiErrorField } from '@repo/shared/api';
import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { staffProfileEditSchema, type UpdateStaffProfileInput } from './update-staff-profile';

/** Member profile fields in visual order. */
export const staffProfileFieldOrder = ['name', 'email', 'phone'] as const;
export type StaffProfileField = (typeof staffProfileFieldOrder)[number];

const tooLong = (issue: { code: string }) => issue.code === 'too_big';
export const staffProfileFieldCopy: FieldErrorCopy<StaffProfileField> = {
  name: (issue) => (tooLong(issue) ? { key: 'Họ và tên tối đa 200 ký tự.' } : { key: 'Nhập họ và tên thành viên.' }),
  email: (issue) => loginEmailFieldError(issue, { key: 'Nhập email đăng nhập của thành viên.' }),
  phone: (issue) =>
    tooLong(issue)
      ? { key: 'Số điện thoại tối đa 50 ký tự.' }
      : { key: 'Số điện thoại chỉ gồm chữ số, dấu cách và các ký tự + ( ) . -' },
};

export function staffProfileFieldErrors(input: UpdateStaffProfileInput): FieldErrors<StaffProfileField> {
  const { originalEmail, ...draft } = input;
  return zodFieldErrors(
    staffProfileEditSchema(originalEmail).safeParse(draft).error,
    staffProfileFieldOrder,
    staffProfileFieldCopy,
  );
}

/** The field a refused profile save names: a taken or malformed email, or the field the backend reports. */
export function staffProfileServerField(error: unknown): StaffProfileField | undefined {
  const code = apiErrorCode(error);
  if (code === 'STAFF_EMAIL_EXISTS' || code === 'STAFF_EMAIL_INVALID') return 'email';
  const field = apiErrorField(error);
  return staffProfileFieldOrder.find((name) => name === field);
}

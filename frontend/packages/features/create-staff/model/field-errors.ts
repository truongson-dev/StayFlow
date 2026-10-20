import { loginEmailFieldError, newPasswordFieldError } from '@repo/entities/session';
import { apiErrorCode, apiErrorField } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { createStaffInputSchema, staffVerificationCodeSchema } from './create-staff.schema';

/** New member fields in visual order. */
export const createStaffFieldOrder = ['name', 'email', 'phone', 'password', 'roleCode'] as const;
export type CreateStaffField = (typeof createStaffFieldOrder)[number];

const tooLong = (issue: { code: string }) => issue.code === 'too_big';
const roleRequired: Message = { key: 'Chọn vai trò cho thành viên.' };
export const createStaffFieldCopy: FieldErrorCopy<CreateStaffField> = {
  name: (issue) => (tooLong(issue) ? { key: 'Họ và tên tối đa 200 ký tự.' } : { key: 'Nhập họ và tên thành viên.' }),
  email: (issue) => loginEmailFieldError(issue, { key: 'Nhập email đăng nhập của thành viên.' }),
  phone: (issue) =>
    tooLong(issue)
      ? { key: 'Số điện thoại tối đa 50 ký tự.' }
      : { key: 'Số điện thoại chỉ gồm chữ số, dấu cách và các ký tự + ( ) . -' },
  password: newPasswordFieldError,
  roleCode: roleRequired,
};

/**
 * Problems of a new member draft. `roleAllowed` says whether the chosen role is one the actor may grant; the
 * list comes from the access query, so a role outside it is reported like a missing one.
 */
export function createStaffFieldErrors(
  input: { name: string; email: string; phone: string; password: string; roleCode: string },
  roleAllowed: boolean,
): FieldErrors<CreateStaffField> {
  const errors = zodFieldErrors(
    createStaffInputSchema.safeParse(input).error,
    createStaffFieldOrder,
    createStaffFieldCopy,
  );
  if (!errors.roleCode && !roleAllowed) errors.roleCode = roleRequired;
  return errors;
}

/** The manager verification code step. */
export function staffVerificationCodeError(code: string): FieldErrors<'code'> {
  return staffVerificationCodeSchema.safeParse(code).success
    ? {}
    : { code: { key: 'Nhập đủ 6 chữ số trong email xác nhận.' } };
}

/** The field a refused create names: a taken or malformed email, the password policy, or a reported field. */
export function createStaffServerField(error: unknown): CreateStaffField | undefined {
  const code = apiErrorCode(error);
  if (code === 'STAFF_EMAIL_EXISTS' || code === 'STAFF_EMAIL_INVALID') return 'email';
  if (code === 'INVALID_PASSWORD' || code === 'STAFF_PASSWORD_LENGTH') return 'password';
  const field = apiErrorField(error);
  return createStaffFieldOrder.find((name) => name === field);
}

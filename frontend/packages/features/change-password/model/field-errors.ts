import { newPasswordFieldError, passwordConfirmationError } from '@repo/entities/session';
import { apiErrorCode } from '@repo/shared/api';
import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { changePasswordSchema } from './actions';

/** Change password fields in visual order. */
export const changePasswordFieldOrder = ['currentPassword', 'newPassword', 'confirmation'] as const;
export type ChangePasswordField = (typeof changePasswordFieldOrder)[number];

/**
 * Why `changePasswordSchema` refuses the change, by field, plus the confirmation: it never reaches the request, so
 * the form checks it against the new password itself.
 */
export function changePasswordFieldErrors(input: {
  currentPassword: string;
  newPassword: string;
  confirmation: string;
}): FieldErrors<ChangePasswordField> {
  const errors: FieldErrors<ChangePasswordField> = zodFieldErrors(
    changePasswordSchema.safeParse({ currentPassword: input.currentPassword, newPassword: input.newPassword }).error,
    ['currentPassword', 'newPassword'],
    { currentPassword: { key: 'Nhập mật khẩu bạn đang dùng.' }, newPassword: newPasswordFieldError },
  );
  const confirmation = passwordConfirmationError(input.newPassword, input.confirmation);
  if (confirmation) errors.confirmation = confirmation;
  return errors;
}

/**
 * The field a refused change names. A wrong current password is a uniform 401 by design and stays a form-level
 * error, so only the password policy maps to a field.
 */
export function changePasswordServerField(error: unknown): ChangePasswordField | undefined {
  return apiErrorCode(error) === 'INVALID_PASSWORD' ? 'newPassword' : undefined;
}

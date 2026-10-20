import { newPasswordFieldError, newPasswordSchema, passwordConfirmationError } from '@repo/entities/session';
import { apiErrorCode } from '@repo/shared/api';
import type { FieldErrors } from '@repo/shared/lib';

/** Reset by link fields in visual order; the token comes from the link, not from a field. */
export const resetPasswordFieldOrder = ['password', 'confirmation'] as const;
export type ResetPasswordField = (typeof resetPasswordFieldOrder)[number];

export function resetPasswordFieldErrors(input: {
  password: string;
  confirmation: string;
}): FieldErrors<ResetPasswordField> {
  const errors: FieldErrors<ResetPasswordField> = {};
  if (!newPasswordSchema.safeParse(input.password).success) errors.password = newPasswordFieldError;
  const confirmation = passwordConfirmationError(input.password, input.confirmation);
  if (confirmation) errors.confirmation = confirmation;
  return errors;
}

/** The field a refused reset names: only the password policy; an expired or used link stays a page error. */
export function resetPasswordServerField(error: unknown): ResetPasswordField | undefined {
  return apiErrorCode(error) === 'INVALID_PASSWORD' ? 'password' : undefined;
}

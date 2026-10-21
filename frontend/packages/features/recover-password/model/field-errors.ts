import { newPasswordFieldError, newPasswordSchema, passwordConfirmationError } from '@repo/entities/session';
import type { FieldErrors } from '@repo/shared/lib';
import { requestPasswordResetSchema, resetPasswordSchema } from './recover-password.schema';

/** Hotel staff recovery fields (Mobile) in visual order, across its email, code and new-password steps. */
export const hotelRecoveryFieldOrder = ['recoveryEmail', 'code', 'newPassword', 'confirmation'] as const;
export type HotelRecoveryField = (typeof hotelRecoveryFieldOrder)[number];

/**
 * Problems of the current recovery step: the work email that receives the code, the 6-digit code, then the new
 * password and its confirmation (the code is sent again with the new password, so that step checks it too).
 */
export function hotelRecoveryFieldErrors(
  step: 'forgot-password' | 'verify-recovery' | 'new-password',
  fields: { recoveryEmail: string; code: string; newPassword: string; confirmation: string },
): FieldErrors<HotelRecoveryField> {
  const errors: FieldErrors<HotelRecoveryField> = {};
  if (step === 'forgot-password') {
    if (!requestPasswordResetSchema.safeParse({ email: fields.recoveryEmail.trim() }).success)
      errors.recoveryEmail = { key: 'Nhập email công việc hợp lệ để nhận mã xác minh.' };
    return errors;
  }
  if (!resetPasswordSchema.shape.code.safeParse(fields.code).success)
    errors.code = { key: 'Nhập đủ 6 chữ số trong email xác minh.' };
  if (step === 'verify-recovery') return errors;
  if (!newPasswordSchema.safeParse(fields.newPassword).success) errors.newPassword = newPasswordFieldError;
  const confirmation = passwordConfirmationError(fields.newPassword, fields.confirmation);
  if (confirmation) errors.confirmation = confirmation;
  return errors;
}

import type { Message } from '@repo/shared/i18n';

/** Field copy for a refused new password (`newPasswordSchema`), shared by every form that sets one. */
export const newPasswordFieldError: Message = { key: 'Mật khẩu cần 6–128 ký tự, có cả chữ và số.' };

/** Field copy for the confirmation of a new password. */
export const passwordConfirmationErrors = {
  missing: { key: 'Nhập lại mật khẩu mới để xác nhận.' },
  mismatch: { key: 'Mật khẩu xác nhận chưa khớp. Nhập lại đúng mật khẩu mới.' },
} as const satisfies Readonly<Record<string, Message>>;

/** The confirmation problem, if any: empty, or different from the new password. */
export function passwordConfirmationError(password: string, confirmation: string): Message | undefined {
  if (!confirmation) return passwordConfirmationErrors.missing;
  return confirmation === password ? undefined : passwordConfirmationErrors.mismatch;
}

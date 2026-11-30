import type { Message } from '@repo/shared/i18n';

/** Field copy for a sign-in email that `loginEmailSchema` refuses for its format. */
export const loginEmailFormatError: Message = { key: 'Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.' };

/**
 * Field copy for a refused `loginEmailSchema` value, shared by every form that sets a sign-in email: `required` is
 * the form's own wording for an empty field; too long and malformed read the same everywhere.
 */
export function loginEmailFieldError(issue: { code: string }, required: Message): Message {
  if (issue.code === 'too_big') return { key: 'Email tối đa 254 ký tự.' };
  return issue.code === 'too_small' ? required : loginEmailFormatError;
}

import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { consoleCredentialsSchema, emailOtpCodeSchema, requestEmailOtpSchema } from './sign-in.schema';

/** Sign-in credential fields in visual order. */
export const signInFieldOrder = ['email', 'password'] as const;
export type SignInField = (typeof signInFieldOrder)[number];

export const signInFieldCopy: FieldErrorCopy<SignInField> = {
  email: { key: 'Nhập email đăng nhập hợp lệ, ví dụ ten@khachsan.vn.' },
  password: (issue) =>
    issue.code === 'too_big' ? { key: 'Mật khẩu tối đa 128 ký tự.' } : { key: 'Nhập mật khẩu của tài khoản.' },
};

/**
 * Problems of the credentials before a code is requested: the Console entrance resolves the role after the password
 * check, Admin names its own login, and the hotel entrance of Mobile and Extension names nothing.
 */
export function signInFieldErrors(
  credentials: { email: string; password: string },
  entrance: 'CONSOLE' | 'ADMIN' | 'HOTEL',
): FieldErrors<SignInField> {
  const parsed =
    entrance === 'CONSOLE'
      ? consoleCredentialsSchema.safeParse(credentials)
      : requestEmailOtpSchema.safeParse({ ...credentials, ...(entrance === 'ADMIN' ? { type: entrance } : {}) });
  return zodFieldErrors(parsed.error, signInFieldOrder, signInFieldCopy);
}

/** The emailed 6-digit sign-in code. */
export function signInCodeFieldErrors(code: string): FieldErrors<'code'> {
  return emailOtpCodeSchema.safeParse(code).success ? {} : { code: { key: 'Nhập đủ 6 chữ số gửi tới email của bạn.' } };
}

import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { changePasswordSchema } from './actions';
import { changePasswordFieldErrors, changePasswordServerField } from './field-errors';

describe('change password field errors', () => {
  it('names each empty or refused value', () => {
    expect(
      Object.keys(changePasswordFieldErrors({ currentPassword: '', newPassword: 'abc', confirmation: '' })),
    ).toEqual(['currentPassword', 'newPassword', 'confirmation']);
  });

  it('reports a confirmation that does not match', () => {
    expect(
      changePasswordFieldErrors({ currentPassword: 'old', newPassword: 'abc123', confirmation: 'abc124' }),
    ).toEqual({
      confirmation: { key: 'Mật khẩu xác nhận chưa khớp. Nhập lại đúng mật khẩu mới.' },
    });
    expect(
      changePasswordFieldErrors({ currentPassword: 'old', newPassword: 'abc123', confirmation: 'abc123' }),
    ).toEqual({});
  });

  it('words every refusal of the schema on its field', () => {
    const base = { currentPassword: 'old', newPassword: 'abc123', confirmation: 'abc123' };
    for (const newPassword of ['abc12', 'x'.repeat(127) + '1' + 'x', 'abcdef', '123456'])
      expect(changePasswordFieldErrors({ ...base, newPassword, confirmation: newPassword })).toEqual({
        newPassword: { key: 'Mật khẩu cần 6–128 ký tự, có cả chữ và số.' },
      });
    expect(changePasswordFieldErrors({ ...base, currentPassword: '' })).toEqual({
      currentPassword: { key: 'Nhập mật khẩu bạn đang dùng.' },
    });
  });

  it('never lets the schema refuse the change without a field error', () => {
    for (const { currentPassword, newPassword } of [
      { currentPassword: '', newPassword: 'abc123' },
      { currentPassword: 'old', newPassword: 'short' },
      { currentPassword: 'old', newPassword: 'x'.repeat(129) + '1' },
      { currentPassword: 'old', newPassword: 'abcdefg' },
    ]) {
      expect(changePasswordSchema.safeParse({ currentPassword, newPassword }).success).toBe(false);
      expect(
        Object.keys(changePasswordFieldErrors({ currentPassword, newPassword, confirmation: newPassword })).length,
      ).toBeGreaterThan(0);
    }
  });

  it('maps only the password policy to a field, never the uniform wrong-password failure', () => {
    const http = (status: number, code?: string) => new ApiRequestError({ kind: 'http', status, message: 'x', code });
    expect(changePasswordServerField(http(400, 'INVALID_PASSWORD'))).toBe('newPassword');
    expect(changePasswordServerField(http(401))).toBeUndefined();
  });
});

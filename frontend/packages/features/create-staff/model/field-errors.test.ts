import { describe, expect, it } from 'vitest';
import { loginEmailFormatError } from '@repo/entities/session';
import { ApiRequestError } from '@repo/shared/api';
import { createStaffFieldErrors, createStaffServerField, staffVerificationCodeError } from './field-errors';

const draft = { name: 'An', email: 'an@example.com', phone: '', password: 'abc123', roleCode: 'housekeeper' };
const http = (code: string, params?: Record<string, string>) =>
  new ApiRequestError({ kind: 'http', status: 409, message: 'x', code, params });

describe('create staff field errors', () => {
  it('accepts a complete draft with an allowed role', () => {
    expect(createStaffFieldErrors(draft, true)).toEqual({});
  });

  it('names every problem with copy that says how to fix it', () => {
    const errors = createStaffFieldErrors({ ...draft, name: ' ', email: '', password: 'abcdef', roleCode: '' }, false);
    expect(Object.keys(errors)).toEqual(['name', 'email', 'password', 'roleCode']);
    expect(errors.password).toEqual({ key: 'Mật khẩu cần 6–128 ký tự, có cả chữ và số.' });
    expect(createStaffFieldErrors({ ...draft, name: 'x'.repeat(201) }, true).name).toEqual({
      key: 'Họ và tên tối đa 200 ký tự.',
    });
  });

  it('tells an empty, an over-long and a malformed sign-in email apart on the field', () => {
    const email = (value: string) => createStaffFieldErrors({ ...draft, email: value }, true).email;
    expect(email('')).toEqual({ key: 'Nhập email đăng nhập của thành viên.' });
    expect(email(`${'a'.repeat(250)}@x.vn`)).toEqual({ key: 'Email tối đa 254 ký tự.' });
    for (const bad of ['an', 'an@example', 'an@example.c', 'an@example.123', 'an@@example.com', 'an@-example.com']) {
      expect(email(bad), bad).toEqual(loginEmailFormatError);
    }
    expect(email('an@example.xn--p1ai')).toBeUndefined();
  });

  it('reports a role the actor may not grant like a missing role', () => {
    expect(createStaffFieldErrors(draft, false)).toEqual({ roleCode: { key: 'Chọn vai trò cho thành viên.' } });
  });

  it('accepts phone formatting characters and rejects letters', () => {
    expect(createStaffFieldErrors({ ...draft, phone: '+84 (90) 123.45-67' }, true)).toEqual({});
    expect(createStaffFieldErrors({ ...draft, phone: '090a123' }, true).phone).toEqual({
      key: 'Số điện thoại chỉ gồm chữ số, dấu cách và các ký tự + ( ) . -',
    });
    expect(createStaffFieldErrors({ ...draft, phone: '1'.repeat(51) }, true).phone).toEqual({
      key: 'Số điện thoại tối đa 50 ký tự.',
    });
  });

  it('asks for the full verification code', () => {
    expect(staffVerificationCodeError('12345').code).toBeDefined();
    expect(staffVerificationCodeError('123456')).toEqual({});
  });

  it('puts a taken or malformed email and the password policy on their fields', () => {
    expect(createStaffServerField(http('STAFF_EMAIL_EXISTS'))).toBe('email');
    expect(createStaffServerField(http('STAFF_EMAIL_INVALID', { field: 'email' }))).toBe('email');
    expect(createStaffServerField(http('STAFF_EMAIL_INVALID'))).toBe('email');
    expect(createStaffServerField(http('INVALID_PASSWORD'))).toBe('password');
    expect(createStaffServerField(http('INVALID_INPUT', { field: 'phone' }))).toBe('phone');
    expect(createStaffServerField(http('STAFF_NOT_FOUND'))).toBeUndefined();
  });
});

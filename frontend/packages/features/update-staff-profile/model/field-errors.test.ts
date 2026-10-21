import { describe, expect, it } from 'vitest';
import { loginEmailFormatError } from '@repo/entities/session';
import { ApiRequestError } from '@repo/shared/api';
import { staffProfileFieldErrors, staffProfileServerField } from './field-errors';

describe('staff profile field errors', () => {
  it('names a missing name and email and an over-long phone', () => {
    expect(staffProfileFieldErrors({ staffId: 's', name: '', email: ' ', phone: '1'.repeat(51) })).toEqual({
      name: { key: 'Nhập họ và tên thành viên.' },
      email: { key: 'Nhập email đăng nhập của thành viên.' },
      phone: { key: 'Số điện thoại tối đa 50 ký tự.' },
    });
    expect(staffProfileFieldErrors({ staffId: 's', name: 'An', email: 'a@b.co', phone: null })).toEqual({});
  });

  it('names a malformed sign-in email on the email field', () => {
    for (const email of ['a@b.c', 'a@b.123', 'a@b', 'a b@c.vn']) {
      expect(staffProfileFieldErrors({ staffId: 's', name: 'An', email, phone: null }), email).toEqual({
        email: loginEmailFormatError,
      });
    }
  });

  it('accepts phone formatting characters and rejects letters', () => {
    expect(staffProfileFieldErrors({ staffId: 's', name: 'An', email: 'a@b.co', phone: '+84 (90) 123.45-67' })).toEqual(
      {},
    );
    expect(staffProfileFieldErrors({ staffId: 's', name: 'An', email: 'a@b.co', phone: '+84 call 90' })).toEqual({
      phone: { key: 'Số điện thoại chỉ gồm chữ số, dấu cách và các ký tự + ( ) . -' },
    });
  });

  it('puts a taken or malformed email on the email field', () => {
    const refused = (code: string) => new ApiRequestError({ kind: 'http', status: 409, message: 'x', code });
    expect(staffProfileServerField(refused('STAFF_EMAIL_EXISTS'))).toBe('email');
    expect(staffProfileServerField(refused('STAFF_EMAIL_INVALID'))).toBe('email');
  });
});

it('allows name and phone edits with the unchanged legacy login email', () => {
  const draft = {
    staffId: 'staff',
    name: 'Changed',
    phone: '0900000000',
    originalEmail: 'legacy@hotel.123',
    email: ' LEGACY@HOTEL.123 ',
  };
  expect(staffProfileFieldErrors(draft)).toEqual({});
  expect(staffProfileFieldErrors({ ...draft, email: 'other@hotel.123' })).toHaveProperty('email');
});

import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import {
  agencyFieldErrors,
  agencyMemberFieldErrors,
  agencyServerField,
  agencyTransferFieldErrors,
} from './field-errors';

const draft = { name: 'Đối tác An', email: 'an@example.com', phone: '', password: 'abc123' };

describe('agency field errors', () => {
  it('accepts a complete Agency and only asks for a password while creating', () => {
    expect(agencyFieldErrors(draft, true)).toEqual({});
    expect(agencyFieldErrors({ ...draft, password: '' }, false)).toEqual({});
  });

  it('names every problem in visual order', () => {
    expect(
      Object.keys(agencyFieldErrors({ name: ' ', email: 'x', phone: '9'.repeat(51), password: 'abcdef' }, true)),
    ).toEqual(['name', 'email', 'phone', 'password']);
    expect(Object.keys(agencyMemberFieldErrors({ ...draft, name: '', password: '1' }, true))).toEqual([
      'name',
      'password',
    ]);
    expect(agencyMemberFieldErrors({ ...draft, email: '' }, false).email).toEqual({
      key: 'Nhập email đăng nhập hợp lệ của thành viên.',
    });
  });

  it('holds a sign-in email to the login rule and an organization contact to the older one', () => {
    const malformed = { ...draft, email: 'an@example.123' };
    expect(agencyFieldErrors(malformed, true).email).toEqual({ key: 'Nhập email hợp lệ, ví dụ ten@congty.vn.' });
    expect(agencyMemberFieldErrors(malformed, true).email).toEqual({
      key: 'Nhập email đăng nhập hợp lệ của thành viên.',
    });
    expect(agencyMemberFieldErrors(malformed, false).email).toEqual({
      key: 'Nhập email đăng nhập hợp lệ của thành viên.',
    });
    // Editing an organization changes its contact address, which never signs anyone in.
    expect(agencyFieldErrors({ ...malformed, password: '' }, false)).toEqual({ email: expect.anything() });
    expect(agencyFieldErrors({ ...draft, email: 'an@example.com', password: '' }, false)).toEqual({});
  });

  it('puts a taken or malformed email on the email field', () => {
    const refused = (code: string) => new ApiRequestError({ kind: 'http', status: 409, message: 'x', code });
    expect(agencyServerField(refused('AGENCY_EMAIL_EXISTS'))).toBe('email');
    expect(agencyServerField(refused('AGENCY_EMAIL_INVALID'))).toBe('email');
    expect(agencyServerField(new Error('x'))).toBeUndefined();
  });

  it('asks for a receiving Agency only while hotels need one', () => {
    expect(agencyTransferFieldErrors(0, '')).toEqual({});
    expect(agencyTransferFieldErrors(2, 'agency-2')).toEqual({});
    expect(agencyTransferFieldErrors(2, '').recipient).toBeDefined();
  });
});

it('validates only a changed login email when editing a legacy member', () => {
  const draft = { name: 'Changed', phone: '0900000000', email: ' LEGACY@PARTNER.123 ' };
  expect(agencyMemberFieldErrors(draft, false, 'legacy@partner.123')).toEqual({});
  expect(agencyMemberFieldErrors({ ...draft, email: 'other@partner.123' }, false, 'legacy@partner.123')).toHaveProperty(
    'email',
  );
  expect(agencyMemberFieldErrors(draft, true, 'legacy@partner.123')).toHaveProperty('email');
});

import { describe, expect, it } from 'vitest';
import { hotelRecoveryFieldErrors } from './field-errors';

describe('hotel recovery field errors', () => {
  const fields = { recoveryEmail: 'an@example.com', code: '123456', newPassword: 'abc123', confirmation: 'abc123' };

  it('checks only the current step', () => {
    expect(hotelRecoveryFieldErrors('forgot-password', { ...fields, code: '' })).toEqual({});
    expect(hotelRecoveryFieldErrors('verify-recovery', { ...fields, newPassword: '' })).toEqual({});
    expect(hotelRecoveryFieldErrors('new-password', fields)).toEqual({});
  });

  it('names the email, code and password problems', () => {
    expect(hotelRecoveryFieldErrors('forgot-password', { ...fields, recoveryEmail: 'an' }).recoveryEmail).toBeDefined();
    expect(hotelRecoveryFieldErrors('verify-recovery', { ...fields, code: '12' }).code).toBeDefined();
    expect(
      Object.keys(hotelRecoveryFieldErrors('new-password', { ...fields, newPassword: 'abcdef', confirmation: 'x' })),
    ).toEqual(['newPassword', 'confirmation']);
  });
});

import { describe, expect, it } from 'vitest';
import { signInCodeFieldErrors, signInFieldErrors } from './field-errors';

describe('sign-in field errors', () => {
  it('accepts valid credentials on every entrance', () => {
    expect(signInFieldErrors({ email: 'an@example.com', password: 'x' }, 'CONSOLE')).toEqual({});
    expect(signInFieldErrors({ email: 'an@example.com', password: 'x' }, 'ADMIN')).toEqual({});
    expect(signInFieldErrors({ email: 'an@example.com', password: 'x' }, 'HOTEL')).toEqual({});
  });

  it('names a wrong email and a missing or too long password', () => {
    expect(Object.keys(signInFieldErrors({ email: 'an', password: '' }, 'CONSOLE'))).toEqual(['email', 'password']);
    expect(signInFieldErrors({ email: 'an@example.com', password: 'x'.repeat(129) }, 'ADMIN').password).toEqual({
      key: 'Mật khẩu tối đa 128 ký tự.',
    });
  });

  it('names the problems of the hotel entrance, which sends no role', () => {
    expect(Object.keys(signInFieldErrors({ email: 'an', password: '' }, 'HOTEL'))).toEqual(['email', 'password']);
  });

  it('asks for the full code', () => {
    expect(signInCodeFieldErrors('12345').code).toBeDefined();
    expect(signInCodeFieldErrors('123456')).toEqual({});
  });
});

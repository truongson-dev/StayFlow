import { expect, it } from 'vitest';
import { guestTermsFieldErrors } from './field-errors';

it('asks the guest to accept the terms until they do', () => {
  expect(guestTermsFieldErrors(false)).toEqual({ terms: { key: 'Hãy đồng ý với Điều khoản sử dụng để tiếp tục.' } });
  expect(guestTermsFieldErrors(true)).toEqual({});
});

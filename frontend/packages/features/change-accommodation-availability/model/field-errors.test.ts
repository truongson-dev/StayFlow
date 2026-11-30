import { expect, it } from 'vitest';
import { availabilityCodeSchema } from './code';
import { availabilityCodeFieldErrors } from './field-errors';

it('accepts exactly six digits', () => {
  expect(availabilityCodeFieldErrors('012345')).toEqual({});
});

it('words every refusal of the code schema on the code field', () => {
  for (const code of ['', '12345', '1234567', '12a456']) {
    expect(availabilityCodeSchema.safeParse(code).success).toBe(false);
    expect(availabilityCodeFieldErrors(code)).toEqual({ code: { key: 'Nhập đủ 6 chữ số trong email xác nhận.' } });
  }
});

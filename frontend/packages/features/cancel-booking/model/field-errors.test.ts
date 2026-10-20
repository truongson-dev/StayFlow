import { expect, it } from 'vitest';
import { cancelBookingFieldErrors } from './field-errors';
import { cancelBookingInputSchema } from './input';

it('requires a non-blank cancellation reason', () => {
  expect(cancelBookingFieldErrors({ bookingId: 'b1', reason: 'Khách hủy' })).toEqual({});
  expect(cancelBookingFieldErrors({ bookingId: 'b1', reason: '  ' })).toEqual({
    reason: { key: 'Nhập lý do hủy đặt phòng.' },
  });
});

it('caps the reason at the schema limit', () => {
  expect(cancelBookingFieldErrors({ bookingId: 'b1', reason: 'x'.repeat(501) })).toEqual({
    reason: { key: 'Tối đa {0} ký tự.', values: [500] },
  });
});

it('never lets the schema refuse the reason without a field error', () => {
  for (const reason of ['', ' ', 'x'.repeat(501)]) {
    const input = { bookingId: 'b1', reason };
    expect(cancelBookingInputSchema.safeParse(input).success).toBe(false);
    expect(Object.keys(cancelBookingFieldErrors(input))).toEqual(['reason']);
  }
});

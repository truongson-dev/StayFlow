import { expect, it, vi } from 'vitest';
import { checkoutReservationInputSchema } from '../index';
import { checkoutReservationFieldErrors } from './field-errors';

const none = { asking: true, feeUndecided: false, linesInvalid: false, lateUndecided: false, keyMissing: false };

it('shows a refusal of the request on the field that typed it', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const parsed = checkoutReservationInputSchema.safeParse({ reservationId: 'r', reviewNote: 'n'.repeat(501) });
  expect(checkoutReservationFieldErrors({ ...none, error: parsed.error })).toEqual({
    reviewNote: { key: 'Tối đa {0} ký tự.', values: [500] },
  });
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it("asks the step's own questions, and nothing on the inspection step", () => {
  expect(
    checkoutReservationFieldErrors({
      ...none,
      error: undefined,
      feeUndecided: true,
      lateUndecided: true,
      keyMissing: true,
    }),
  ).toEqual({
    reviewChoice: { key: 'Chọn có phí phát sinh hoặc không có phí.' },
    lateChoice: { key: 'Chọn tính hoặc miễn phụ thu trả muộn.' },
    keyReturned: { key: 'Xác nhận đã nhận lại chìa khóa để hoàn tất.' },
  });
  expect(checkoutReservationFieldErrors({ ...none, error: undefined, linesInvalid: true })).toEqual({
    lines: { key: 'Nhập đủ mô tả, số lượng và đơn giá hợp lệ cho từng khoản phí.' },
  });
  expect(checkoutReservationFieldErrors({ ...none, asking: false, error: undefined, keyMissing: true })).toEqual({});
});

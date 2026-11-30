import { expect, it, vi } from 'vitest';
import { checkOutStayInputSchema } from '../index';
import { bookingCheckoutChargesFieldErrors, bookingCheckoutKeyFieldErrors } from './field-errors';

const decided = {
  error: null,
  choice: 'none',
  linesParsed: true,
  earlyUnconfirmed: false,
  lateUndecided: false,
} as const;

it('asks the fee decision, its lines and each pending policy answer', () => {
  expect(bookingCheckoutChargesFieldErrors(decided)).toEqual({});
  expect(
    bookingCheckoutChargesFieldErrors({ ...decided, choice: '', earlyUnconfirmed: true, lateUndecided: true }),
  ).toEqual({
    choice: { key: 'Chọn có phí phát sinh hoặc không có phí.' },
    earlyConfirmed: { key: 'Xác nhận đồng ý điều chỉnh tiền phòng để tiếp tục.' },
    lateChoice: { key: 'Chọn tính hoặc miễn phụ thu trả muộn.' },
  });
  expect(bookingCheckoutChargesFieldErrors({ ...decided, choice: 'fee', linesParsed: false })).toEqual({
    lines: { key: 'Nhập đủ mô tả, số lượng và đơn giá hợp lệ cho từng khoản phí.' },
  });
});

it('shows a charges request the schema refuses on the fee lines', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const lines = Array.from({ length: 51 }, () => ({ description: 'Nước', quantity: 1, unitAmount: 1000 }));
  const { error } = checkOutStayInputSchema.safeParse({ bookingId: 'b', step: 'charges', lines });
  expect(bookingCheckoutChargesFieldErrors({ ...decided, choice: 'fee', error })).toEqual({
    lines: { key: 'Nhập đủ mô tả, số lượng và đơn giá hợp lệ cho từng khoản phí.' },
  });
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it('asks for the returned key', () => {
  expect(bookingCheckoutKeyFieldErrors(true)).toEqual({
    keyReturned: { key: 'Xác nhận đã nhận lại chìa khóa để hoàn tất.' },
  });
  expect(bookingCheckoutKeyFieldErrors(false)).toEqual({});
});

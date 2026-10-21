import { expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { createBookingInputSchema } from '../index';
import { ApiRequestError } from '@repo/shared/api';
import { applyVoucherFieldErrors, bookingStayProblem, createBookingFieldErrors } from './field-errors';

const valid = {
  checkIn: '2026-10-30T07:00:00+07:00',
  checkOut: '2026-10-31T05:00:00+07:00',
  source: 'DIRECT',
  status: 'CONFIRMED',
  rooms: [{ roomTypeId: 'deluxe' }],
  bookingForOther: false,
  booker: { fullName: 'Nguyễn An' },
};
const errorsOf = (input: Record<string, unknown>, voucherUnapplied = false) =>
  createBookingFieldErrors(createBookingInputSchema.safeParse(input).error, voucherUnapplied);

it('accepts a complete request and an existing booker without a typed name', () => {
  expect(errorsOf(valid)).toEqual({});
  expect(errorsOf({ ...valid, booker: undefined, bookerGuestId: 'guest-1' })).toEqual({});
});

it('reports every refused field of the request in visual order', () => {
  const errors = errorsOf(
    {
      ...valid,
      booker: { fullName: ' ' },
      bookingForOther: true,
      stayingGuest: { fullName: '' },
      checkIn: '',
      checkOut: '',
      rooms: [{ roomTypeId: 'deluxe' }, { roomTypeId: '' }],
    },
    true,
  );
  expect(Object.keys(errors)).toEqual(['name', 'stayingName', 'checkIn', 'checkOut', 'rooms', 'voucher']);
  expect(errors.name).toEqual({ key: 'Nhập họ tên người đặt.' });
  expect(errors.stayingName).toEqual({ key: 'Nhập họ tên người lưu trú.' });
  expect(errors.rooms).toEqual({ key: 'Chọn hạng phòng cho từng phòng.' });
  expect(errors.voucher).toEqual({ key: 'Bấm Áp dụng để kiểm tra mã hoặc Bỏ mã để tiếp tục không dùng voucher.' });
  expect(errorsOf({ ...valid, checkOut: valid.checkIn })).toEqual({
    checkOut: { key: 'Giờ trả phòng phải sau giờ nhận phòng.' },
  });
  expect(errorsOf({ ...valid, rooms: [] })).toEqual({ rooms: { key: 'Chọn hạng phòng cho từng phòng.' } });
});

it('puts a too long value on its own field with the schema limit', () => {
  const errors = errorsOf({
    ...valid,
    booker: { fullName: 'A', phone: '1'.repeat(21), email: `${'a'.repeat(250)}@x.vn` },
    bookingForOther: true,
    stayingGuest: { fullName: 'B'.repeat(121), phone: '2'.repeat(21) },
    note: 'n'.repeat(501),
  });
  expect(errors).toEqual({
    phone: { key: 'Tối đa {0} ký tự.', values: [20] },
    email: { key: 'Tối đa {0} ký tự.', values: [254] },
    stayingName: { key: 'Tối đa {0} ký tự.', values: [120] },
    stayingPhone: { key: 'Tối đa {0} ký tự.', values: [20] },
    note: { key: 'Tối đa {0} ký tự.', values: [500] },
  });
});

it('never refuses the request without a field to show it on', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  for (const input of [
    { ...valid, source: 'NOPE' },
    { ...valid, booker: undefined },
    { ...valid, bookingForOther: true },
    { ...valid, stayingGuest: { fullName: 'B' } },
    { ...valid, voucherCode: ' ' },
    {},
  ]) {
    const parsed = createBookingInputSchema.safeParse(input);
    expect(parsed.success).toBe(false);
    expect(Object.keys(createBookingFieldErrors(parsed.error, false)).length).toBeGreaterThan(0);
  }
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it('asks for a code before checking a voucher', () => {
  expect(applyVoucherFieldErrors('')).toEqual({ code: { key: 'Nhập mã voucher để áp dụng.' } });
  expect(applyVoucherFieldErrors('SUMMER')).toEqual({});
});

it('does not infer a date-order problem from an unrelated client refinement', () => {
  const error = new ZodError([
    { code: 'custom', path: ['checkOut'], message: 'Other rule', params: { reason: 'NEW_RULE' } },
  ]);
  expect(createBookingFieldErrors(error, false)).toEqual({
    checkOut: { key: 'Ngày hoặc giờ trả phòng không hợp lệ.' },
  });
});

it.each([
  [
    'DAY_RATE_REQUIRES_LATER_DATE',
    'Gói theo ngày yêu cầu ngày trả phòng sau ngày nhận phòng. Hãy đổi ngày trả hoặc chọn gói theo giờ.',
  ],
  [
    'IN_HOUSE_STAY_CAN_ONLY_EXTEND',
    'Không thể rút ngắn ngày trả của khách đang lưu trú. Nếu khách rời sớm, hãy thực hiện quy trình Trả phòng.',
  ],
  ['STAY_DURATION_LIMIT_EXCEEDED', 'Thời gian lưu trú vượt giới hạn cho phép. Vui lòng kiểm tra lại ngày trả phòng.'],
])('explains check-out reason %s without inferring the selected rate plan', (reason, key) => {
  const error = new ApiRequestError({
    kind: 'http',
    status: 400,
    code: 'BOOKING_INVALID_INPUT',
    params: { field: 'checkOut', reason },
    message: 'internal',
  });
  expect(bookingStayProblem(error)).toEqual({
    field: 'checkOutDate',
    message: { key },
  });
});

it.each([undefined, 'NEW_REASON', 'constructor', true, 123])(
  'uses safe copy for missing or unknown reason %s',
  (reason) => {
    const error = new ApiRequestError({
      kind: 'http',
      status: 400,
      code: 'BOOKING_INVALID_INPUT',
      params: { field: 'checkOut', ...(reason === undefined ? {} : { reason }) },
      message: 'A day-rate stay must leave later',
    });
    expect(bookingStayProblem(error)).toEqual({
      field: 'checkOutDate',
      message: { key: 'Ngày hoặc giờ trả phòng không hợp lệ.' },
    });
  },
);

it.each(['BOOKING_INVALID_INPUT', 'PRICING_INVALID_INPUT'])('maps date reasons from %s to their own fields', (code) => {
  for (const [field, reason, key, target] of [
    ['checkIn', 'CHECK_IN_REQUIRED', 'Chọn ngày và giờ nhận phòng.', 'checkIn'],
    ['checkOut', 'CHECK_OUT_REQUIRED', 'Chọn ngày và giờ trả phòng.', 'checkOutDate'],
    ['checkIn', 'INVALID_DATE_TIME_FORMAT', 'Vui lòng chọn lại ngày và giờ nhận phòng.', 'checkIn'],
    ['checkOut', 'INVALID_DATE_TIME_FORMAT', 'Vui lòng chọn lại ngày và giờ trả phòng.', 'checkOutDate'],
    [
      'checkOut',
      'CHECK_OUT_MUST_BE_AFTER_CHECK_IN',
      'Ngày và giờ trả phòng phải sau ngày và giờ nhận phòng.',
      'checkOutDate',
    ],
  ] as const) {
    expect(
      bookingStayProblem(
        new ApiRequestError({ kind: 'http', status: 400, message: 'Refused', code, params: { field, reason } }),
      ),
    ).toEqual({ field: target, message: { key } });
  }
});

it('focuses the departure time for a known future-time refusal', () => {
  expect(
    bookingStayProblem(
      new ApiRequestError({
        kind: 'http',
        status: 400,
        message: 'Refused',
        code: 'BOOKING_INVALID_INPUT',
        params: { field: 'checkOut', reason: 'CHECK_OUT_MUST_BE_IN_FUTURE' },
      }),
    ),
  ).toEqual({ field: 'checkOut', message: { key: 'Ngày và giờ trả phòng phải sau thời điểm hiện tại.' } });
});

it('does not apply a reason to the wrong field or owning context', () => {
  expect(
    bookingStayProblem(
      new ApiRequestError({
        kind: 'http',
        status: 400,
        message: 'Refused',
        code: 'BOOKING_INVALID_INPUT',
        params: { field: 'checkIn', reason: 'DAY_RATE_REQUIRES_LATER_DATE' },
      }),
    ),
  ).toEqual({ field: 'checkIn', message: { key: 'Ngày hoặc giờ nhận phòng không hợp lệ.' } });
  expect(
    bookingStayProblem(
      new ApiRequestError({
        kind: 'http',
        status: 400,
        message: 'Refused',
        code: 'PRICING_INVALID_INPUT',
        params: { field: 'checkOut', reason: 'DAY_RATE_REQUIRES_LATER_DATE' },
      }),
    ),
  ).toEqual({ field: 'checkOutDate', message: { key: 'Ngày hoặc giờ trả phòng không hợp lệ.' } });
  expect(
    bookingStayProblem(
      new ApiRequestError({
        kind: 'http',
        status: 400,
        message: 'Refused',
        code: 'BOOKING_INVALID_INPUT',
        params: { field: 'rooms', reason: 'DAY_RATE_REQUIRES_LATER_DATE' },
      }),
    ),
  ).toBeNull();
  expect(bookingStayProblem(new Error('offline'))).toBeNull();
});

it('shows the hotel overnight window on the stay group, with a fallback for missing configuration params', () => {
  const error = new ApiRequestError({
    kind: 'http',
    status: 400,
    code: 'PRICING_OVERNIGHT_OUT_OF_WINDOW',
    params: { startTime: '20:30', endTime: '09:30' },
    message: 'internal',
  });
  expect(bookingStayProblem(error)).toMatchObject({ field: 'stay', message: { values: ['20:30', '09:30'] } });
  expect(
    bookingStayProblem(
      new ApiRequestError({ kind: 'http', status: 400, code: 'PRICING_OVERNIGHT_OUT_OF_WINDOW', message: 'internal' }),
    )?.message.key,
  ).toBe('Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.');
});

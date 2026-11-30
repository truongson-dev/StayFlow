import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { describeError } from './error-message';

type Params = Record<string, string | number | boolean>;

/**
 * Pins the rendered copy (key and slot values) of the codes whose message is built from the backend params, so the
 * shared param readers can change without a word of a message changing. Each row: code, status, params, message.
 */
const pinned: ReadonlyArray<readonly [string, number, Params, Message]> = [
  [
    'OTP_COOLDOWN',
    429,
    { retryAfterSeconds: 45 },
    { key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.', values: [45] },
  ],
  ['OTP_COOLDOWN', 429, {}, { key: 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.' }],
  ['OTP_COOLDOWN', 429, { retryAfterSeconds: 0 }, { key: 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.' }],
  ['OTP_COOLDOWN', 429, { retryAfterSeconds: '45' }, { key: 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.' }],
  [
    'STAFF_PASSWORD_LENGTH',
    400,
    { min: 8, max: 64 },
    { key: 'Mật khẩu phải có từ {0} đến {1} ký tự.', values: [8, 64] },
  ],
  ['STAFF_PASSWORD_LENGTH', 400, { min: 8 }, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  ['STAFF_PASSWORD_LENGTH', 400, {}, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  ['INVALID_PASSWORD', 400, { min: 6, max: 20 }, { key: 'Mật khẩu phải có từ {0} đến {1} ký tự.', values: [6, 20] }],
  [
    'PAYLOAD_TOO_LARGE',
    413,
    { maxBytes: 26214400 },
    { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [25] },
  ],
  [
    'PAYLOAD_TOO_LARGE',
    413,
    { maxBytes: 1572864 },
    { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [1.5] },
  ],
  ['PAYLOAD_TOO_LARGE', 413, { maxBytes: 1 }, { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [0] }],
  ['PAYLOAD_TOO_LARGE', 413, { maxBytes: 0 }, { key: 'Tệp quá lớn.' }],
  ['PAYLOAD_TOO_LARGE', 413, { maxBytes: 'big' }, { key: 'Tệp quá lớn.' }],
  ['PAYLOAD_TOO_LARGE', 413, {}, { key: 'Tệp quá lớn.' }],
  [
    'COMMUNICATION_MEDIA_TOO_LARGE',
    413,
    { maxBytes: 10485760 },
    { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [10] },
  ],
  ['COMMUNICATION_TOO_MANY_ATTACHMENTS', 400, { max: 10 }, { key: 'Chỉ được đính kèm tối đa {0} tệp.', values: [10] }],
  ['COMMUNICATION_TOO_MANY_ATTACHMENTS', 400, {}, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  ['SUPPORT_TOO_MANY_ATTACHMENTS', 400, { max: 3 }, { key: 'Chỉ được đính kèm tối đa {0} tệp.', values: [3] }],
  ['SUPPORT_TOO_MANY_ATTACHMENTS', 400, { max: 0 }, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  ['COMMUNICATION_INVALID_MEDIA', 400, {}, { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' }],
  ['COMMUNICATION_MEDIA_TYPE_MISMATCH', 400, {}, { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' }],
  ['COMMUNICATION_MESSAGE_TOO_LONG', 400, { max: 4000 }, { key: 'Tin nhắn tối đa {0} ký tự.', values: [4000] }],
  ['COMMUNICATION_MESSAGE_TOO_LONG', 400, {}, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  [
    'NOT_FOUND',
    404,
    {},
    { key: 'Ứng dụng chưa tương thích với máy chủ. Vui lòng cập nhật ứng dụng hoặc liên hệ quản trị viên.' },
  ],
  [
    'METHOD_NOT_ALLOWED',
    405,
    {},
    { key: 'Ứng dụng chưa tương thích với máy chủ. Vui lòng cập nhật ứng dụng hoặc liên hệ quản trị viên.' },
  ],
  [
    'NOT_ACCEPTABLE',
    406,
    {},
    { key: 'Ứng dụng chưa tương thích với máy chủ. Vui lòng cập nhật ứng dụng hoặc liên hệ quản trị viên.' },
  ],
  [
    'UNSUPPORTED_MEDIA_TYPE',
    415,
    {},
    { key: 'Ứng dụng chưa tương thích với máy chủ. Vui lòng cập nhật ứng dụng hoặc liên hệ quản trị viên.' },
  ],
  [
    'PRICING_VOUCHER_MIN_SPEND',
    400,
    { minSpend: 500000 },
    { key: 'Mã giảm giá cần tổng tiền tối thiểu {0}.', values: ['500.000 ₫'] },
  ],
  ['PRICING_VOUCHER_MIN_SPEND', 400, { minSpend: 0 }, { key: 'Tổng tiền chưa đạt mức tối thiểu của mã giảm giá.' }],
  ['PRICING_VOUCHER_MIN_SPEND', 400, {}, { key: 'Tổng tiền chưa đạt mức tối thiểu của mã giảm giá.' }],
  [
    'PRICING_OVERNIGHT_OUT_OF_WINDOW',
    400,
    { startTime: '14:00', endTime: '12:00' },
    {
      key: 'Giá qua đêm chỉ áp dụng một đêm, nhận từ {0} và trả trước {1} hôm sau. Hãy chọn giá theo ngày.',
      values: ['14:00', '12:00'],
    },
  ],
  [
    'PRICING_OVERNIGHT_OUT_OF_WINDOW',
    400,
    { startTime: '14:00' },
    { key: 'Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.' },
  ],
  [
    'PRICING_OVERNIGHT_OUT_OF_WINDOW',
    400,
    { startTime: '2pm', endTime: '12:00' },
    { key: 'Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.' },
  ],
  [
    'BOOKING_BALANCE_DUE',
    409,
    { balance: 1250000 },
    { key: 'Khách còn nợ {0}. Hãy thu đủ trước khi tiếp tục.', values: ['1.250.000 ₫'] },
  ],
  ['BOOKING_BALANCE_DUE', 409, { balance: 0 }, { key: 'Khách còn nợ. Hãy thu đủ trước khi tiếp tục.' }],
  ['BOOKING_BALANCE_DUE', 409, {}, { key: 'Khách còn nợ. Hãy thu đủ trước khi tiếp tục.' }],
  [
    'BOOKING_CHECKOUT_CASH_PENDING',
    409,
    { amount: 200000, staffNames: 'An, Bình' },
    {
      key: 'Buồng phòng {0} đang giữ {1} của phòng này, nhận tiền trước khi trả phòng.',
      values: ['An, Bình', '200.000 ₫'],
    },
  ],
  [
    'BOOKING_CHECKOUT_CASH_PENDING',
    409,
    { staffNames: 'An' },
    { key: 'Buồng phòng {0} đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.', values: ['An'] },
  ],
  [
    'BOOKING_CHECKOUT_CASH_PENDING',
    409,
    { amount: 200000 },
    { key: 'Buồng phòng đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.' },
  ],
  [
    'BOOKING_CHECKOUT_CASH_PENDING',
    409,
    { staffNames: '  ' },
    { key: 'Buồng phòng đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.' },
  ],
  [
    'BOOKING_CHECKOUT_CASH_PENDING',
    409,
    {},
    { key: 'Buồng phòng đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.' },
  ],
  [
    'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS',
    409,
    { orderCodes: 'A1, A2', count: 2 },
    {
      key: 'Còn {0} đơn dịch vụ chưa giao ({1}). Hãy giao hoặc hủy các đơn này trước khi trả phòng.',
      values: [2, 'A1, A2'],
    },
  ],
  [
    'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS',
    409,
    { orderCodes: 'A1', count: 1 },
    { key: 'Đơn dịch vụ {0} chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.', values: ['A1'] },
  ],
  [
    'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS',
    409,
    { orderCodes: 'A1' },
    { key: 'Đơn dịch vụ {0} chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.', values: ['A1'] },
  ],
  [
    'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS',
    409,
    { count: 3 },
    { key: 'Phòng còn đơn dịch vụ chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.' },
  ],
  [
    'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS',
    409,
    {},
    { key: 'Phòng còn đơn dịch vụ chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.' },
  ],
  [
    'GUEST_INVALID_INPUT',
    400,
    { field: 'people[1].documentNumber' },
    { key: 'Số giấy tờ bắt buộc với người lớn và phải đúng loại giấy tờ.' },
  ],
  ['GUEST_INVALID_INPUT', 400, { field: 'fullName' }, { key: 'Họ tên phải từ 2 đến 120 ký tự và không chứa số.' }],
  ['GUEST_INVALID_INPUT', 400, { field: 'unknown' }, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  ['GUEST_INVALID_INPUT', 400, { field: '  ' }, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  ['GUEST_INVALID_INPUT', 400, {}, { key: 'Vui lòng kiểm tra thông tin đã nhập.' }],
  [
    'GUEST_PROFILE_PHONE_TAKEN',
    409,
    { guestName: 'Nguyễn An' },
    { key: 'Số điện thoại đã thuộc khách {0}.', values: ['Nguyễn An'] },
  ],
  ['GUEST_PROFILE_PHONE_TAKEN', 409, { guestName: ' ' }, { key: 'Số điện thoại đã thuộc một khách khác.' }],
  ['GUEST_PROFILE_PHONE_TAKEN', 409, {}, { key: 'Số điện thoại đã thuộc một khách khác.' }],
  [
    'PROPERTY_PMS_AMBIGUOUS_RESOURCE',
    409,
    { name: 'Tầng 1' },
    { key: 'Có nhiều mục trên PMS cùng tên “{0}”.', values: ['Tầng 1'] },
  ],
  [
    'PROPERTY_PMS_AMBIGUOUS_RESOURCE',
    409,
    {},
    { key: 'Dữ liệu đã thay đổi hoặc thao tác không còn phù hợp. Vui lòng tải lại.' },
  ],
  [
    'PROPERTY_PMS_ROOM_TYPE_MISSING',
    409,
    { type: 'Deluxe' },
    { key: 'Không tìm thấy loại phòng “{0}” từ PMS.', values: ['Deluxe'] },
  ],
  [
    'PROPERTY_PMS_ROOM_TYPE_MISSING',
    409,
    {},
    { key: 'Dữ liệu đã thay đổi hoặc thao tác không còn phù hợp. Vui lòng tải lại.' },
  ],
  [
    'BOOKING_INVALID_STATE',
    409,
    { reason: 'LAST_ROOM', pendingRooms: 2 },
    {
      key: 'Đây là phòng cuối đang ở, còn {0} phòng chưa nhận. Hãy nhận phòng hoặc bỏ phòng chưa đến ở Chi tiết đặt phòng rồi dùng Trả phòng.',
      values: [2],
    },
  ],
  [
    'BOOKING_INVALID_STATE',
    409,
    { reason: 'LAST_ROOM' },
    { key: 'Đây là phòng cuối của đặt phòng. Hãy dùng Trả phòng để chốt hóa đơn.' },
  ],
  [
    'BOOKING_INVALID_STATE',
    409,
    { reason: 'ROOM_PENDING', pendingRooms: 3 },
    {
      key: 'Còn {0} phòng chưa nhận. Hãy nhận phòng hoặc bỏ phòng chưa đến ở Chi tiết đặt phòng trước khi trả phòng.',
      values: [3],
    },
  ],
  [
    'BOOKING_INVALID_STATE',
    409,
    { reason: 'ROOM_PENDING' },
    {
      key: 'Còn {0} phòng chưa nhận. Hãy nhận phòng hoặc bỏ phòng chưa đến ở Chi tiết đặt phòng trước khi trả phòng.',
      values: [1],
    },
  ],
  [
    'FINANCE_SHIFT_CASH_INSUFFICIENT',
    409,
    { available: 150000 },
    { key: 'Tiền mặt trong ca chỉ còn {0}, không đủ để chi khoản này.', values: ['150.000 ₫'] },
  ],
  [
    'FINANCE_SHIFT_CASH_INSUFFICIENT',
    409,
    { available: 0 },
    { key: 'Tiền mặt trong ca chỉ còn {0}, không đủ để chi khoản này.', values: ['0 ₫'] },
  ],
];

it.each(pinned)('renders %s (%i, %j) exactly as before', (code, status, params, expected) => {
  const error = new ApiRequestError({ kind: 'http', status, message: 'Backend text', code, params });
  expect(describeError(error)).toEqual(expected);
});

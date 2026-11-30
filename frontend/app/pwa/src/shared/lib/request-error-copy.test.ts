import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { describeRequestError } from './request-error';

type Params = Record<string, string | number | boolean>;

/**
 * Pins the rendered copy (key and slot values) of the codes whose message is built from the backend params, so the
 * shared param readers can change without a word of a message changing. Each row: code, status, params, message.
 */
const pinned: ReadonlyArray<readonly [string, number, Params, Message | null]> = [
  ['OTP_COOLDOWN', 429, { retryAfterSeconds: 45 }, null],
  ['OTP_COOLDOWN', 429, {}, null],
  ['OTP_COOLDOWN', 429, { retryAfterSeconds: 0 }, null],
  ['OTP_COOLDOWN', 429, { retryAfterSeconds: '45' }, null],
  ['STAFF_PASSWORD_LENGTH', 400, { min: 8, max: 64 }, null],
  ['STAFF_PASSWORD_LENGTH', 400, { min: 8 }, null],
  ['STAFF_PASSWORD_LENGTH', 400, {}, null],
  ['INVALID_PASSWORD', 400, { min: 6, max: 20 }, null],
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
  ['COMMUNICATION_TOO_MANY_ATTACHMENTS', 400, {}, null],
  ['SUPPORT_TOO_MANY_ATTACHMENTS', 400, { max: 3 }, null],
  ['SUPPORT_TOO_MANY_ATTACHMENTS', 400, { max: 0 }, null],
  ['COMMUNICATION_INVALID_MEDIA', 400, {}, { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' }],
  ['COMMUNICATION_MEDIA_TYPE_MISMATCH', 400, {}, { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' }],
  ['COMMUNICATION_MESSAGE_TOO_LONG', 400, { max: 4000 }, { key: 'Tin nhắn tối đa {0} ký tự.', values: [4000] }],
  ['COMMUNICATION_MESSAGE_TOO_LONG', 400, {}, null],
  ['NOT_FOUND', 404, {}, { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ lễ tân.' }],
  [
    'METHOD_NOT_ALLOWED',
    405,
    {},
    { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ lễ tân.' },
  ],
  [
    'NOT_ACCEPTABLE',
    406,
    {},
    { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ lễ tân.' },
  ],
  [
    'UNSUPPORTED_MEDIA_TYPE',
    415,
    {},
    { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ lễ tân.' },
  ],
  [
    'GUEST_INVALID_INPUT',
    400,
    { field: 'checkInDate', maxDays: 7 },
    { key: 'Ngày nhận phòng phải từ hôm nay và trong vòng {0} ngày tới.', values: [7] },
  ],
  [
    'GUEST_INVALID_INPUT',
    400,
    { field: 'checkInDate' },
    { key: 'Ngày nhận phòng phải từ hôm nay và nằm trong thời gian khách sạn cho phép khai báo trước.' },
  ],
  [
    'GUEST_INVALID_INPUT',
    400,
    { field: 'representative.address' },
    { key: 'Thông tin người đại diện chưa hợp lệ. Vui lòng kiểm tra lại.' },
  ],
  [
    'GUEST_INVALID_INPUT',
    400,
    { field: 'people[2].email' },
    { key: 'Thông tin thành viên {0} chưa hợp lệ. Vui lòng kiểm tra lại.', values: [3] },
  ],
  ['GUEST_INVALID_INPUT', 400, {}, { key: 'Thông tin khai báo chưa hợp lệ. Vui lòng kiểm tra lại.' }],
  [
    'BOOKING_INVALID_STATE',
    409,
    { reason: 'ROOM_PENDING', pendingRooms: 2 },
    {
      key: 'Đặt phòng của bạn còn {0} phòng chưa nhận. Vui lòng liên hệ lễ tân để xử lý trước khi trả phòng.',
      values: [2],
    },
  ],
  [
    'BOOKING_INVALID_STATE',
    409,
    { reason: 'ROOM_PENDING' },
    { key: 'Đặt phòng của bạn còn phòng chưa nhận. Vui lòng liên hệ lễ tân để xử lý trước khi trả phòng.' },
  ],
  ['BOOKING_INVALID_STATE', 409, { reason: 'OTHER' }, null],
  [
    'GUEST_RATE_LIMITED',
    429,
    { retryAfterSeconds: 30 },
    { key: 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau {0} giây.', values: [30] },
  ],
  ['GUEST_RATE_LIMITED', 429, {}, { key: 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau.' }],
];

it.each(pinned)('renders %s (%i, %j) exactly as before', (code, status, params, expected) => {
  const error = new ApiRequestError({ kind: 'http', status, message: 'Backend text', code, params });
  expect(describeRequestError(error)).toEqual(expected);
});

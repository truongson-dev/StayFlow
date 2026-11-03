import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { requestError } from './request-error';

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
  ['OTP_COOLDOWN', 429, {}, { key: 'Vui lòng chờ một lát trước khi thử lại.' }],
  ['OTP_COOLDOWN', 429, { retryAfterSeconds: 0 }, { key: 'Vui lòng chờ một lát trước khi thử lại.' }],
  ['OTP_COOLDOWN', 429, { retryAfterSeconds: '45' }, { key: 'Vui lòng chờ một lát trước khi thử lại.' }],
  [
    'STAFF_PASSWORD_LENGTH',
    400,
    { min: 8, max: 64 },
    { key: 'Mật khẩu phải có từ {0} đến {1} ký tự.', values: [8, 64] },
  ],
  ['STAFF_PASSWORD_LENGTH', 400, { min: 8 }, { key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.' }],
  ['STAFF_PASSWORD_LENGTH', 400, {}, { key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.' }],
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
  ['COMMUNICATION_TOO_MANY_ATTACHMENTS', 400, { max: 10 }, { key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.' }],
  ['COMMUNICATION_TOO_MANY_ATTACHMENTS', 400, {}, { key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.' }],
  ['SUPPORT_TOO_MANY_ATTACHMENTS', 400, { max: 3 }, { key: 'Chỉ được đính kèm tối đa {0} tệp.', values: [3] }],
  ['SUPPORT_TOO_MANY_ATTACHMENTS', 400, { max: 0 }, { key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.' }],
  ['COMMUNICATION_INVALID_MEDIA', 400, {}, { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' }],
  ['COMMUNICATION_MEDIA_TYPE_MISMATCH', 400, {}, { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' }],
  ['COMMUNICATION_MESSAGE_TOO_LONG', 400, { max: 4000 }, { key: 'Tin nhắn không được quá 10.000 ký tự.' }],
  ['COMMUNICATION_MESSAGE_TOO_LONG', 400, {}, { key: 'Tin nhắn không được quá 10.000 ký tự.' }],
  [
    'NOT_FOUND',
    404,
    {},
    { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ quản trị viên.' },
  ],
  [
    'METHOD_NOT_ALLOWED',
    405,
    {},
    { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ quản trị viên.' },
  ],
  [
    'NOT_ACCEPTABLE',
    406,
    {},
    { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ quản trị viên.' },
  ],
  [
    'UNSUPPORTED_MEDIA_TYPE',
    415,
    {},
    { key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ quản trị viên.' },
  ],
  [
    'PRICING_VOUCHER_MIN_SPEND',
    400,
    { minSpend: 500000 },
    { key: 'Tiền phòng chưa đạt giá trị tối thiểu {0} VND.', values: [500000] },
  ],
  ['PRICING_VOUCHER_MIN_SPEND', 400, { minSpend: 0 }, { key: 'Tiền phòng chưa đạt giá trị tối thiểu của voucher.' }],
  ['PRICING_VOUCHER_MIN_SPEND', 400, {}, { key: 'Tiền phòng chưa đạt giá trị tối thiểu của voucher.' }],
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
    'DATA_IMPORT_TOO_MANY_SHEETS',
    400,
    { limit: 5 },
    { key: 'File có quá nhiều sheet. Mỗi lần nhập tối đa {0} sheet.', values: [5] },
  ],
  ['DATA_IMPORT_TOO_MANY_SHEETS', 400, {}, { key: 'File có quá nhiều sheet.' }],
  [
    'DATA_IMPORT_TOO_MANY_ROWS',
    400,
    { limit: 1000 },
    { key: 'File có quá nhiều dòng. Mỗi lần nhập tối đa {0} dòng.', values: [1000] },
  ],
  ['DATA_IMPORT_TOO_MANY_ROWS', 400, { limit: 0 }, { key: 'File có quá nhiều dòng.' }],
  [
    'DATA_IMPORT_FILE_TOO_LARGE',
    413,
    { maxBytes: 5242880 },
    { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [5] },
  ],
];

it.each(pinned)('renders %s (%i, %j) exactly as before', (code, status, params, expected) => {
  const error = new ApiRequestError({ kind: 'http', status, message: 'Backend text', code, params });
  expect(requestError(error)).toEqual(expected);
});

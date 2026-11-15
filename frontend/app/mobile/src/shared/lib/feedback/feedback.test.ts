import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { VoiceMediaError, VoiceTeardownError } from '@repo/shared/platform';
import { hotelClock } from '../hotel-clock';
import { describeError } from './index';

/** Same shape as a feature error that carries its own copy, e.g. `SupportSubmissionError`. */
class CarriedError extends Error {
  constructor(readonly detail: Message) {
    super(detail.key);
  }
}

const http = (status: number, code?: string, params?: Record<string, string | number | boolean>) =>
  new ApiRequestError({
    kind: 'http',
    status,
    message: 'Backend text',
    ...(code ? { code } : {}),
    ...(params ? { params } : {}),
  });

describe('mobile error copy', () => {
  it('chooses copy by backend code before the HTTP status', () => {
    expect(describeError(http(409, 'TASK_NOT_IN_PROGRESS'))).toEqual({
      key: 'Công việc không còn ở trạng thái đang thực hiện.',
    });
    expect(describeError(http(403, 'COMMUNICATION_EDIT_NOT_SENDER'))).toEqual({
      key: 'Chỉ người gửi mới sửa được tin nhắn.',
    });
    expect(describeError(http(409, 'INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE'))).toEqual({
      key: 'Khách đã trả phòng nên không thể giao đơn này. Vui lòng báo lễ tân hủy đơn.',
    });
    expect(describeError(http(409, 'PROPERTY_PMS_NATIVE_MONEY_OPEN'))).toEqual({
      key: 'Còn việc chưa xử lý xong trong StayFlow, không thể chuyển sang PMS ngoài.',
    });
  });

  it('tells voice that cannot start apart from a server fault', () => {
    expect(describeError(http(503, 'COMMUNICATION_VOICE_UNAVAILABLE'))).toEqual({
      key: 'Bộ đàm tạm thời không dùng được. Vui lòng thử lại sau.',
    });
  });

  it('tells which step of a voice join stopped and what to do about it', () => {
    expect(describeError(new VoiceMediaError('CONNECT_FAILED', 'could not establish pc connection'))).toEqual({
      key: 'Chưa kết nối được âm thanh bộ đàm. Hãy thử lại hoặc đổi sang Wi-Fi/4G khác.',
    });
    expect(describeError(new VoiceMediaError('MICROPHONE_DENIED', 'Microphone permission was denied'))).toEqual({
      key: 'Chưa được phép dùng micro. Hãy bật quyền Micro trong cài đặt ứng dụng rồi vào lại bộ đàm.',
    });
  });

  it('words a voice join that ran out of time like one that could not connect, and not as a generic failure', () => {
    expect(describeError(new VoiceMediaError('CONNECT_TIMEOUT', 'Voice media connect timed out'))).toEqual(
      describeError(new VoiceMediaError('CONNECT_FAILED', 'could not establish pc connection')),
    );
    expect(describeError(new VoiceMediaError('CONNECT_TIMEOUT', 'Voice media connect timed out'))).toEqual({
      key: 'Chưa kết nối được âm thanh bộ đàm. Hãy thử lại hoặc đổi sang Wi-Fi/4G khác.',
    });
  });

  it('says the phone could not switch the walkie-talkie off when a local teardown step failed', () => {
    expect(
      describeError(new VoiceTeardownError(['MEDIA_DISCONNECT'], 'Voice could not be switched off on this device')),
    ).toEqual({ key: 'Chưa tắt được bộ đàm trên máy. Hãy thử lại.' });
  });

  it('does not read a bundle of unrelated failures as a teardown failure', () => {
    expect(describeError(new AggregateError([new Error('disconnect')], 'Voice cleanup failed'))).toEqual({
      key: 'Chưa thể hoàn tất thao tác. Vui lòng thử lại hoặc liên hệ quản trị viên.',
    });
  });

  it('fills slots from the error params', () => {
    expect(describeError(http(400, 'STAFF_PASSWORD_LENGTH', { min: 12, max: 128 }))).toEqual({
      key: 'Mật khẩu phải có từ {0} đến {1} ký tự.',
      values: [12, 128],
    });
    expect(describeError(http(413, 'SUPPORT_MEDIA_TOO_LARGE', { maxBytes: 10 * 1024 * 1024 }))).toEqual({
      key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.',
      values: [10],
    });
  });

  it('falls back to the status for generic codes and missing params', () => {
    expect(describeError(http(409, 'TASK_CONFLICT'))).toEqual({
      key: 'Dữ liệu đã thay đổi hoặc thao tác không còn khả dụng. Vui lòng làm mới.',
    });
    expect(describeError(http(400, 'COMMUNICATION_TOO_MANY_ATTACHMENTS'))).toEqual({
      key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
    });
  });

  it('tells an unknown route or a server fault apart from a lost session', () => {
    const incompatible = {
      key: 'Ứng dụng chưa tương thích với máy chủ. Vui lòng cập nhật ứng dụng hoặc liên hệ quản trị viên.',
    };
    expect(describeError(http(404, 'NOT_FOUND'))).toEqual(incompatible);
    expect(describeError(http(405, 'METHOD_NOT_ALLOWED'))).toEqual(incompatible);
    expect(describeError(http(406, 'NOT_ACCEPTABLE'))).toEqual(incompatible);
    expect(describeError(http(415, 'UNSUPPORTED_MEDIA_TYPE'))).toEqual(incompatible);
    expect(describeError(http(413, 'PAYLOAD_TOO_LARGE', { maxBytes: 50 * 1024 * 1024 }))).toEqual({
      key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.',
      values: [50],
    });
    expect(describeError(http(413, 'PAYLOAD_TOO_LARGE'))).toEqual({ key: 'Tệp quá lớn.' });
    expect(describeError(http(500, 'INTERNAL_ERROR'), 'verification')).toEqual({
      key: 'Máy chủ gặp sự cố. Vui lòng thử lại sau hoặc liên hệ quản trị viên.',
    });
    expect(describeError(http(429, 'STAFF_VERIFICATION_COOLDOWN', { retryAfterSeconds: 30 }))).toEqual({
      key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.',
      values: [30],
    });
  });

  it('words a 401 on a plain read as an expired session and keeps the code wording for verification', () => {
    expect(describeError(http(401, 'AUTHENTICATION_FAILED'))).toEqual({
      key: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    });
    expect(describeError(http(401, 'AUTHENTICATION_FAILED'), 'verification')).toEqual({
      key: 'Mã xác minh hoặc phiên đăng nhập không còn hợp lệ. Vui lòng yêu cầu mã mới; đăng nhập lại nếu lỗi tiếp tục.',
    });
  });

  it('shows the copy a feature error carries, such as a support submission', () => {
    expect(describeError(new CarriedError({ key: 'Tối đa 5 tệp đính kèm.' }))).toEqual({
      key: 'Tối đa 5 tệp đính kèm.',
    });
  });
});

it('distinguishes a required work shift from a genuine permission refusal', () => {
  expect(describeError(http(403, 'WORK_SHIFT_REQUIRED')).key).toBe(
    'Bạn đang ngoài ca. Bắt đầu ca làm việc trước khi thực hiện thao tác này.',
  );
  expect(describeError(http(403)).key).not.toContain('ngoài ca');
});

it('distinguishes a missing plan feature from personal authorization and off-duty failures', () => {
  const error = new ApiRequestError({
    kind: 'http',
    status: 403,
    code: 'SUBSCRIPTION_FEATURE_UNAVAILABLE',
    message: 'internal',
  });
  expect(describeError(error).key).toBe('Gói hiện tại chưa bao gồm tính năng này. Vui lòng liên hệ quản lý khách sạn.');
});

it('explains an unassigned plan separately from personal permissions', () => {
  const error = new ApiRequestError({ kind: 'http', status: 403, code: 'SUBSCRIPTION_REQUIRED', message: 'internal' });
  expect(describeError(error).key).toBe('Cơ sở chưa được gán gói StayFlow. Vui lòng liên hệ quản lý khách sạn.');
});

it('explains an expired plan as a lock, not a missing permission', () => {
  const error = new ApiRequestError({ kind: 'http', status: 403, code: 'SUBSCRIPTION_EXPIRED', message: 'internal' });
  expect(describeError(error).key).toBe('Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.');
});

it('names the lock time on the hotel clock, and leaves it out without one', () => {
  const error = http(403, 'SUBSCRIPTION_EXPIRED', { expiresAt: '2027-01-01T03:00:00Z' });
  const clock = hotelClock('vi-VN', 'Asia/Ho_Chi_Minh');
  expect(describeError(error, 'operation', { clock })).toEqual({
    key: 'Gói StayFlow của cơ sở đã hết hạn lúc {0}. Vui lòng liên hệ quản lý khách sạn.',
    values: ['10:00 01/01/2027'],
  });
  expect(describeError(error).key).toBe('Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.');
  expect(describeError(http(403, 'SUBSCRIPTION_EXPIRED', { expiresAt: 'soon' }), 'operation', { clock }).key).toBe(
    'Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.',
  );
});

import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { describeRequestError } from './request-error';

const http = (status: number, code?: string, params?: Record<string, string | number | boolean>) =>
  new ApiRequestError({
    kind: 'http',
    status,
    message: 'Backend text',
    ...(code ? { code } : {}),
    ...(params ? { params } : {}),
  });

describe('guest request error copy', () => {
  it('chooses copy by backend code', () => {
    expect(describeRequestError(http(410, 'RESERVATION_EXPIRED'))).toEqual({
      key: 'Lưu trú của bạn đã hết hạn. Vui lòng liên hệ lễ tân nếu cần hỗ trợ.',
    });
    expect(describeRequestError(http(409, 'COMMUNICATION_CHANNEL_ARCHIVED'))).toEqual({
      key: 'Hội thoại này không còn nhận tin nhắn.',
    });
  });

  it('fills slots from the error params', () => {
    expect(describeRequestError(http(413, 'COMMUNICATION_MEDIA_TOO_LARGE', { maxBytes: 25 * 1024 * 1024 }))).toEqual({
      key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.',
      values: [25],
    });
    expect(describeRequestError(http(400, 'COMMUNICATION_MESSAGE_TOO_LONG', { max: 4000 }))).toEqual({
      key: 'Tin nhắn tối đa {0} ký tự.',
      values: [4000],
    });
    expect(describeRequestError(http(400, 'COMMUNICATION_MESSAGE_TOO_LONG'))).toBeNull();
  });

  it('points pre-check-in refusals at the field, the declaration window and the retry delay', () => {
    expect(describeRequestError(http(400, 'GUEST_INVALID_INPUT', { field: 'checkInDate' }))).toEqual({
      key: 'Ngày nhận phòng phải từ hôm nay và nằm trong thời gian khách sạn cho phép khai báo trước.',
    });
    expect(describeRequestError(http(400, 'GUEST_INVALID_INPUT', { field: 'checkInDate', maxDays: 7 }))).toEqual({
      key: 'Ngày nhận phòng phải từ hôm nay và trong vòng {0} ngày tới.',
      values: [7],
    });
    expect(describeRequestError(http(400, 'GUEST_INVALID_INPUT', { field: 'people[2].documentNumber' }))).toEqual({
      key: 'Thông tin thành viên {0} chưa hợp lệ. Vui lòng kiểm tra lại.',
      values: [3],
    });
    expect(describeRequestError(http(400, 'GUEST_INVALID_INPUT', { field: 'representative.address' }))).toEqual({
      key: 'Thông tin người đại diện chưa hợp lệ. Vui lòng kiểm tra lại.',
    });
    expect(describeRequestError(http(400, 'GUEST_INVALID_INPUT'))).toEqual({
      key: 'Thông tin khai báo chưa hợp lệ. Vui lòng kiểm tra lại.',
    });
    expect(describeRequestError(http(429, 'GUEST_RATE_LIMITED', { retryAfterSeconds: 42 }))).toEqual({
      key: 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau {0} giây.',
      values: [42],
    });
  });

  it('keeps a closed declaration neutral: used at check-in and expired look the same', () => {
    expect(describeRequestError(http(401, 'GUEST_UNAUTHENTICATED'))).toEqual({
      key: 'Bản khai báo này đã được dùng để nhận phòng hoặc đã hết hạn. Nếu cần hỗ trợ, vui lòng liên hệ lễ tân.',
    });
  });

  it('tells the guest an order runs short, without stock counts, and why an order is refused', () => {
    expect(
      describeRequestError(http(409, 'INVENTORY_ORDER_PRICE_CHANGED', { total: 343, expectedTotal: 342 })),
    ).toEqual({
      key: 'Giá đã thay đổi. Vui lòng xem tổng tiền mới trước khi đặt hàng.',
    });
    expect(describeRequestError(http(409, 'INVENTORY_ORDER_STOCK_SHORT', { itemId: 'item-1', stock: 3 }))).toEqual({
      key: 'Một món trong giỏ không còn đủ hàng. Vui lòng giảm số lượng rồi đặt lại.',
    });
    for (const code of ['INVENTORY_PMS_MODE_EXTERNAL', 'BOOKING_PMS_MODE_EXTERNAL'] as const)
      expect(describeRequestError(http(409, code))).toEqual({
        key: 'Dịch vụ này chưa có ở khách sạn. Vui lòng liên hệ lễ tân.',
      });
    expect(describeRequestError(http(409, 'INVENTORY_ORDER_STOCK_SHORT'))).toEqual({
      key: 'Một món trong giỏ không còn đủ hàng. Vui lòng giảm số lượng rồi đặt lại.',
    });
    expect(describeRequestError(http(409, 'INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE'))).toEqual({
      key: 'Bạn chỉ đặt được hàng khi đã nhận phòng. Vui lòng liên hệ lễ tân.',
    });
    expect(describeRequestError(http(409, 'TASK_CANCEL_OWNED'))).toEqual({
      key: 'Nhân viên đã nhận việc này nên không hủy được nữa. Vui lòng liên hệ lễ tân.',
    });
    expect(describeRequestError(http(409, 'INVENTORY_IDEMPOTENCY_CONFLICT'))).toEqual({
      key: 'Đơn này đã được gửi với nội dung khác. Vui lòng kiểm tra mục Dịch vụ trước khi đặt lại.',
    });
  });

  it('explains a checkout held by a group room still to arrive and leaves other booking states to the card', () => {
    expect(
      describeRequestError(
        http(409, 'BOOKING_INVALID_STATE', { status: 'PENDING', reason: 'ROOM_PENDING', pendingRooms: 2 }),
      ),
    ).toEqual({
      key: 'Đặt phòng của bạn còn {0} phòng chưa nhận. Vui lòng liên hệ lễ tân để xử lý trước khi trả phòng.',
      values: [2],
    });
    expect(describeRequestError(http(409, 'BOOKING_INVALID_STATE', { reason: 'ROOM_PENDING' }))).toEqual({
      key: 'Đặt phòng của bạn còn phòng chưa nhận. Vui lòng liên hệ lễ tân để xử lý trước khi trả phòng.',
    });
    expect(describeRequestError(http(409, 'BOOKING_INVALID_STATE', { status: 'CHECKED_OUT' }))).toBeNull();
  });

  it('tells an unknown route or a server fault apart from an ended stay', () => {
    const incompatible = {
      key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ lễ tân.',
    };
    expect(describeRequestError(http(404, 'NOT_FOUND'))).toEqual(incompatible);
    expect(describeRequestError(http(405, 'METHOD_NOT_ALLOWED'))).toEqual(incompatible);
    expect(describeRequestError(http(406, 'NOT_ACCEPTABLE'))).toEqual(incompatible);
    expect(describeRequestError(http(415, 'UNSUPPORTED_MEDIA_TYPE'))).toEqual(incompatible);
    expect(describeRequestError(http(413, 'PAYLOAD_TOO_LARGE', { maxBytes: 50 * 1024 * 1024 }))).toEqual({
      key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.',
      values: [50],
    });
    expect(describeRequestError(http(413, 'PAYLOAD_TOO_LARGE'))).toEqual({ key: 'Tệp quá lớn.' });
    expect(describeRequestError(http(500, 'INTERNAL_ERROR'))).toEqual({
      key: 'Hệ thống tạm thời gián đoạn. Vui lòng thử lại sau.',
    });
  });

  it('leaves generic and unknown failures to each screen', () => {
    expect(describeRequestError(http(400, 'ANALYTIC_INVALID_INPUT'))).toBeNull();
    expect(describeRequestError(http(500))).toBeNull();
    expect(describeRequestError(new ApiRequestError({ kind: 'network', message: 'offline' }))).toBeNull();
    expect(describeRequestError(new Error('boom'))).toBeNull();
  });
});

it('distinguishes a missing plan feature from personal authorization and off-duty failures', () => {
  const error = new ApiRequestError({
    kind: 'http',
    status: 403,
    code: 'SUBSCRIPTION_FEATURE_UNAVAILABLE',
    message: 'internal',
  });
  expect(describeRequestError(error)?.key).toBe('Khách sạn chưa bật tính năng này. Vui lòng liên hệ lễ tân.');
});

it('explains an unassigned plan separately from personal permissions', () => {
  const error = new ApiRequestError({ kind: 'http', status: 403, code: 'SUBSCRIPTION_REQUIRED', message: 'internal' });
  expect(describeRequestError(error)?.key).toBe('Dịch vụ hiện chưa sẵn sàng. Vui lòng liên hệ lễ tân.');
});

it('explains an expired plan as a lock, not a missing permission', () => {
  const error = new ApiRequestError({ kind: 'http', status: 403, code: 'SUBSCRIPTION_EXPIRED', message: 'internal' });
  expect(describeRequestError(error)?.key).toBe('Dịch vụ hiện chưa sẵn sàng. Vui lòng liên hệ lễ tân.');
});

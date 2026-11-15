import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { describeError } from './error-message';
import { formatBusinessDate } from './booking-labels';

const http = (status: number, code?: string, params?: Record<string, string | number | boolean>) =>
  new ApiRequestError({
    kind: 'http',
    status,
    message: 'Backend text',
    ...(code ? { code } : {}),
    ...(params ? { params } : {}),
  });

describe('extension error copy', () => {
  it('explains stale edit prices without losing the draft', () => {
    expect(describeError(http(409, 'BOOKING_PRICE_CHANGED'))).toEqual({
      key: 'Giá hoặc khoản thanh toán đã thay đổi. Vui lòng xem lại chênh lệch trước khi lưu.',
    });
  });
  it('chooses copy by backend code before the HTTP status', () => {
    expect(describeError(http(409, 'TASK_SELF_CLAIM_CLOSED'))).toEqual({
      key: 'Công việc này không còn nhận được nữa.',
    });
    expect(describeError(http(409, 'RESERVATION_OVERLAP'))).toEqual({
      key: 'Phòng đã có lưu trú trong khoảng thời gian này.',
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

  it('fills slots from the error params', () => {
    expect(describeError(http(413, 'COMMUNICATION_MEDIA_TOO_LARGE', { maxBytes: 25 * 1024 * 1024 }))).toEqual({
      key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.',
      values: [25],
    });
    expect(describeError(http(429, 'OTP_COOLDOWN', { retryAfterSeconds: 42 }))).toEqual({
      key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.',
      values: [42],
    });
    expect(describeError(http(409, 'PROPERTY_PMS_AMBIGUOUS_RESOURCE', { name: 'P101' }))).toEqual({
      key: 'Có nhiều mục trên PMS cùng tên “{0}”.',
      values: ['P101'],
    });
    expect(
      describeError(http(400, 'PRICING_OVERNIGHT_OUT_OF_WINDOW', { startTime: '22:00', endTime: '12:00' })),
    ).toEqual({
      key: 'Giá qua đêm chỉ áp dụng một đêm, nhận từ {0} và trả trước {1} hôm sau. Hãy chọn giá theo ngày.',
      values: ['22:00', '12:00'],
    });
    expect(describeError(http(400, 'PRICING_OVERNIGHT_OUT_OF_WINDOW'))).toEqual({
      key: 'Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.',
    });
  });

  it('falls back to the status when a code is generic or its params are missing', () => {
    expect(describeError(http(404, 'PROPERTY_NOT_FOUND'))).toEqual({ key: 'Không tìm thấy dữ liệu được yêu cầu.' });
    expect(describeError(http(429, 'OTP_COOLDOWN'))).toEqual({
      key: 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.',
    });
    expect(describeError(http(413, 'TASK_MEDIA_TOO_LARGE'))).toEqual({ key: 'Tệp quá lớn.' });
    // The same expired-session copy as Console and Mobile; a refused code keeps its own copy.
    expect(describeError(http(401, 'AUTHENTICATION_FAILED'))).toEqual({
      key: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    });
    expect(describeError(http(401, 'ACTION_VERIFICATION_FAILED'))).toEqual({
      key: 'Mã xác minh không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu mã mới để xác nhận thao tác.',
    });
  });

  it('tells an unknown route or a server fault apart from missing data and a lost session', () => {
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
    expect(describeError(http(500, 'INTERNAL_ERROR'))).toEqual({
      key: 'Máy chủ gặp sự cố. Vui lòng thử lại sau hoặc liên hệ quản trị viên.',
    });
    expect(describeError(http(429, 'STAFF_VERIFICATION_COOLDOWN', { retryAfterSeconds: 30 }))).toEqual({
      key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.',
      values: [30],
    });
  });

  it('describes front desk failures with their amounts and fields', () => {
    const balance = describeError(http(409, 'BOOKING_BALANCE_DUE', { balance: 300000 }));
    expect(balance.key).toBe('Khách còn nợ {0}. Hãy thu đủ trước khi tiếp tục.');
    expect(String(balance.values?.[0])).toMatch(/300[.,\s\u00a0]000/);
    expect(describeError(http(409, 'BOOKING_BALANCE_DUE'))).toEqual({
      key: 'Khách còn nợ. Hãy thu đủ trước khi tiếp tục.',
    });
    const refund = describeError(http(409, 'BOOKING_REFUND_DUE', { balance: -50000 }));
    expect(refund.key).toBe('Khách đã trả thừa {0}. Hãy hoàn tiền trước khi trả phòng.');
    expect(String(refund.values?.[0])).toMatch(/50[.,\s\u00a0]000/);
    expect(describeError(http(409, 'BOOKING_REFUND_DUE'))).toEqual({
      key: 'Khách đã trả thừa. Hãy hoàn tiền trước khi trả phòng.',
    });
    expect(describeError(http(409, 'BILLING_FOLIO_REQUIRED'))).toEqual({
      key: 'Đặt phòng này có nhiều bảng chi phí. Hãy mở đúng chi phí cần xử lý rồi thử lại.',
    });
    expect(describeError(http(409, 'BILLING_ORDER_ROOM_REQUIRED'))).toEqual({
      key: 'Đặt phòng có nhiều phòng. Hãy chọn phòng tính tiền dịch vụ này.',
    });
    const reduction = describeError(
      http(409, 'BILLING_ADJUSTMENT_NOT_ALLOWED', { status: 'CHECKED_IN', maxReduction: 300000 }),
    );
    expect(reduction.key).toBe('Chỉ được giảm thêm tối đa {0}, bằng phần tiền phòng còn lại.');
    expect(String(reduction.values?.[0])).toMatch(/300[.,\s\u00a0]000/);
    expect(
      describeError(http(409, 'BILLING_ADJUSTMENT_NOT_ALLOWED', { status: 'CHECKED_IN', maxReduction: 0 })),
    ).toEqual({
      key: 'Không còn tiền phòng để giảm trong chi phí này.',
    });
    expect(describeError(http(409, 'BILLING_ADJUSTMENT_NOT_ALLOWED', { status: 'CANCELLED' }))).toEqual({
      key: 'Không thể điều chỉnh chi phí này.',
    });
    expect(describeError(http(409, 'BILLING_PAYMENT_NOT_ALLOWED', { status: 'HOLD', reason: 'HOLD_EXPIRED' }))).toEqual(
      {
        key: 'Đặt phòng giữ chỗ đã hết hạn.',
      },
    );
    expect(describeError(http(409, 'BILLING_PAYMENT_NOT_ALLOWED', { status: 'CANCELLED' }))).toEqual({
      key: 'Đặt phòng này không nhận thanh toán.',
    });
    expect(describeError(http(409, 'BILLING_REFUND_EXCEEDS_OVERPAYMENT', { overpayment: 0 }))).toEqual({
      key: 'Khách chưa trả thừa khoản nào để hoàn.',
    });
    // Payments on account: the desk sees the new balance or what the receivable still holds.
    expect(describeError(http(409, 'BILLING_TRANSFER_BALANCE_CHANGED', { balance: 900000 })).key).toBe(
      'Số dư vừa thay đổi, còn {0}. Hãy kiểm tra rồi chuyển lại.',
    );
    expect(describeError(http(409, 'BILLING_TRANSFER_BALANCE_CHANGED', { balance: -5000 }))).toEqual({
      key: 'Số dư vừa thay đổi. Hãy kiểm tra rồi chuyển lại.',
    });
    expect(describeError(http(409, 'BILLING_RECEIVABLE_EXCEEDS_BALANCE', { balance: 0 }))).toEqual({
      key: 'Không còn số dư nào để ghi công nợ.',
    });
    expect(describeError(http(409, 'BILLING_OTA_COLLECT_NEEDS_OTA_BOOKING'))).toEqual({
      key: 'OTA thu hộ chỉ dùng cho đặt phòng đến từ OTA.',
    });
    expect(describeError(http(409, 'FINANCE_DEBT_CREDIT_EXCEEDS_REMAINING', { remaining: 200000 })).key).toBe(
      'Công nợ chỉ còn {0} chưa thu nên không ghi giảm thêm được.',
    );
    expect(describeError(http(409, 'FINANCE_DEBT_CREDIT_EXCEEDS_REMAINING', { remaining: 0 }))).toEqual({
      key: 'Công nợ đã được thu nên không ghi giảm được.',
    });
    expect(describeError(http(409, 'RESERVATION_BOOKING_OWNED'))).toEqual({
      key: 'Lưu trú này thuộc một đặt phòng. Hãy trả phòng từ đặt phòng.',
    });
    expect(describeError(http(409, 'RESERVATION_NATIVE_PMS_BOOKING_REQUIRED'))).toEqual({
      key: 'Thao tác này chưa khả dụng cho khách sạn của bạn.',
    });
    expect(describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'HOLD', reason: 'HOLD_EXPIRED' }))).toEqual({
      key: 'Đặt phòng giữ chỗ đã hết hạn.',
    });
    expect(
      describeError(
        http(409, 'BOOKING_INVALID_STATE', {
          status: 'CONFIRMED',
          reason: 'BEFORE_ARRIVAL',
          arrivalDate: '2026-09-26',
        }),
      ),
    ).toEqual({
      key: 'Chỉ nhận phòng từ ngày đến {0}. Muốn khách vào sớm, hãy sửa ngày đến của đặt phòng.',
      values: [formatBusinessDate('2026-09-26')],
    });
    expect(
      describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'CONFIRMED', reason: 'BEFORE_ARRIVAL' })),
    ).toEqual({
      key: 'Chưa đến ngày nhận phòng. Muốn khách vào sớm, hãy sửa ngày đến của đặt phòng.',
    });
    expect(describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'IN_HOUSE', reason: 'LAST_ROOM' }))).toEqual({
      key: 'Đây là phòng cuối của đặt phòng. Hãy dùng Trả phòng để chốt hóa đơn.',
    });
    expect(
      describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'CHECKED_IN', reason: 'LAST_ROOM', pendingRooms: 1 })),
    ).toEqual({
      key: 'Đây là phòng cuối đang ở, còn {0} phòng chưa nhận. Hãy nhận phòng hoặc bỏ phòng chưa đến ở Chi tiết đặt phòng rồi dùng Trả phòng.',
      values: [1],
    });
    expect(
      describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'PENDING', reason: 'ROOM_PENDING', pendingRooms: 2 })),
    ).toEqual({
      key: 'Còn {0} phòng chưa nhận. Hãy nhận phòng hoặc bỏ phòng chưa đến ở Chi tiết đặt phòng trước khi trả phòng.',
      values: [2],
    });
    expect(
      describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'CHECKED_IN', reason: 'CHECKOUT_NOT_INITIATED' })),
    ).toEqual({ key: 'Chưa bắt đầu trả phòng cho đặt phòng này. Hãy bắt đầu trả phòng trước.' });
    expect(
      describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'CHECKED_OUT', reason: 'CHECKOUT_FINALIZED' })),
    ).toEqual({ key: 'Đặt phòng đã hoàn tất trả phòng nên không thể hủy.' });
    expect(describeError(http(409, 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED', { nights: 2 }))).toEqual({
      key: 'Khách trả phòng sớm. Hãy xác nhận tính lại tiền phòng.',
    });
    expect(describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'CANCELLED' }))).toEqual({
      key: 'Đặt phòng không còn ở trạng thái phù hợp. Vui lòng tải lại.',
    });
    expect(
      describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'NO_SHOW', reason: 'REINSTATE_CLOSED' })),
    ).toEqual({ key: 'Đã qua ngày làm việc của lần không đến nên không thể khôi phục đặt phòng.' });
    const reversal = (params: Record<string, unknown>) =>
      describeError(http(409, 'BOOKING_INVALID_STATE', { status: 'CHECKED_IN', bookingRoomId: 'br-1', ...params }));
    expect(reversal({ reason: 'REVERSE_CLOSED' })).toEqual({
      key: 'Chỉ hủy nhận phòng được trong ngày làm việc đã nhận phòng.',
    });
    expect(reversal({ reason: 'CHECKOUT_REQUESTED' })).toEqual({
      key: 'Khách đã yêu cầu trả phòng này. Hãy xử lý hoặc hủy yêu cầu trả phòng trước.',
    });
    expect(reversal({ reason: 'EINVOICE_ISSUED' })).toEqual({
      key: 'Đặt phòng đã có hóa đơn điện tử phát hành nên không thể hủy nhận phòng.',
    });
    expect(reversal({ reason: 'FOLIO_POSTED', postedCharges: 2, payments: 0 })).toEqual({
      key: 'Đã có {0} khoản phí và {1} khoản thanh toán ghi vào hóa đơn sau khi nhận phòng. Hãy điều chỉnh hoặc hoàn chúng trước khi hủy nhận phòng.',
      values: [2, 0],
    });
    expect(reversal({ reason: 'FOLIO_POSTED' })).toEqual({
      key: 'Đã có khoản ghi vào hóa đơn sau khi nhận phòng. Hãy điều chỉnh hoặc hoàn chúng trước khi hủy nhận phòng.',
    });
    const early = describeError(http(409, 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED', { amount: 200000 }));
    expect(early.key).toBe('Có phụ thu nhận phòng sớm {0}. Hãy chọn áp dụng hoặc bỏ qua.');
    expect(String(early.values?.[0])).toMatch(/200[.,\s\u00a0]000/);
    expect(describeError(http(409, 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED'))).toEqual({
      key: 'Có phụ thu nhận phòng sớm. Hãy chọn áp dụng hoặc bỏ qua.',
    });
    expect(describeError(http(400, 'GUEST_INVALID_INPUT', { field: 'people[1].documentNumber' }))).toEqual({
      key: 'Số giấy tờ bắt buộc với người lớn và phải đúng loại giấy tờ.',
    });
    expect(describeError(http(400, 'GUEST_INVALID_INPUT', { field: 'purpose' }))).toEqual({
      key: 'Vui lòng kiểm tra thông tin đã nhập.',
    });
    expect(describeError(http(400, 'BOOKING_INVALID_INPUT', { field: 'checkOut' }))).toEqual({
      key: 'Ngày trả phòng phải sau ngày nhận phòng. Khách ở trong ngày hãy tính giá theo giờ.',
    });
    expect(describeError(http(400, 'BOOKING_INVALID_INPUT', { field: 'note' }))).toEqual({
      key: 'Vui lòng kiểm tra thông tin đã nhập.',
    });
    expect(describeError(http(409, 'FINANCE_SHIFT_REQUIRED'))).toEqual({
      key: 'Cần mở ca thu ngân trước khi thu tiền mặt.',
    });
  });

  it('names who holds the guest order cash of a room and how much', () => {
    const held = describeError(http(409, 'BOOKING_CHECKOUT_CASH_PENDING', { amount: 45000, staffNames: 'Lan, Huệ' }));
    expect(held.key).toBe('Buồng phòng {0} đang giữ {1} của phòng này, nhận tiền trước khi trả phòng.');
    expect(held.values?.[0]).toBe('Lan, Huệ');
    expect(String(held.values?.[1])).toMatch(/45[.,\s\u00a0]000/);
    expect(describeError(http(409, 'BOOKING_CHECKOUT_CASH_PENDING', { amount: 45000 }))).toEqual({
      key: 'Buồng phòng đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.',
    });
    // A desk without billing.folio.read gets who holds the cash, not how much (backend decision I9).
    expect(describeError(http(409, 'BOOKING_CHECKOUT_CASH_PENDING', { staffNames: 'Lan' }))).toEqual({
      key: 'Buồng phòng {0} đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.',
      values: ['Lan'],
    });
    expect(describeError(http(409, 'INVENTORY_ORDER_CASH_PENDING')).key).toBe(
      'Buồng phòng đang giữ tiền của đơn này. Hãy nhận tiền trước khi hủy đơn.',
    );
    expect(describeError(http(409, 'INVENTORY_ORDER_CASH_NOT_PENDING')).key).toBe(
      'Tiền của đơn này đã được nhận hoặc không còn chờ nộp. Vui lòng tải lại.',
    );
  });

  it('lists the service orders a checkout waits for', () => {
    expect(
      describeError(http(409, 'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS', { count: 2, orderCodes: 'SO-0001, SO-0002' })),
    ).toEqual({
      key: 'Còn {0} đơn dịch vụ chưa giao ({1}). Hãy giao hoặc hủy các đơn này trước khi trả phòng.',
      values: [2, 'SO-0001, SO-0002'],
    });
    expect(describeError(http(409, 'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS', { count: 1, orderCodes: 'SO-0003' }))).toEqual({
      key: 'Đơn dịch vụ {0} chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.',
      values: ['SO-0003'],
    });
    expect(describeError(http(409, 'BOOKING_CHECKOUT_OPEN_ROOM_ORDERS'))).toEqual({
      key: 'Phòng còn đơn dịch vụ chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.',
    });
  });

  it('tells how much cash the drawer still holds when a payout is too large', () => {
    const short = describeError(http(409, 'FINANCE_SHIFT_CASH_INSUFFICIENT', { available: 1200000 }));
    expect(short.key).toBe('Tiền mặt trong ca chỉ còn {0}, không đủ để chi khoản này.');
    expect(String(short.values?.[0])).toMatch(/1[.,\s\u00a0]200[.,\s\u00a0]000/);
    expect(describeError(http(409, 'FINANCE_SHIFT_CASH_INSUFFICIENT', { available: 0 })).key).toBe(
      'Tiền mặt trong ca chỉ còn {0}, không đủ để chi khoản này.',
    );
    expect(describeError(http(409, 'FINANCE_SHIFT_CASH_INSUFFICIENT'))).toEqual({
      key: 'Tiền mặt trong ca không đủ để chi khoản này.',
    });
  });
});

it('directs a rejected negative quick close to actual counting and a variance note', () => {
  expect(describeError(http(409, 'FINANCE_NEGATIVE_CASH_REQUIRES_COUNT'))).toEqual({
    key: 'Tiền mặt dự kiến đang âm. Hãy kiểm đếm tiền thực tế và ghi chú chênh lệch trước khi đóng ca.',
  });
});

it('explains that stale accounting dates require business-day closure, not cash-shift closure', () => {
  expect(
    describeError(
      http(409, 'FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED', {
        businessDate: '2026-10-15',
        currentCashDate: '2026-10-16',
      }),
    ),
  ).toEqual({ key: 'Ngày kinh doanh trước chưa chốt. Nhờ người có quyền chốt ngày trên Console, rồi thử mở ca lại.' });
});

it('explains monetary overflow with no raw technical field exposed', () => {
  expect(describeError(http(409, 'FINANCE_AMOUNT_OVERFLOW', { field: 'expectedCash' }))).toEqual({
    key: 'Tổng tiền vượt phạm vi hệ thống hỗ trợ. Kiểm tra các khoản tiền hoặc thu hẹp kỳ báo cáo.',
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

it('names the lock time on the hotel clock, and leaves it out without the hotel zone', () => {
  const error = http(403, 'SUBSCRIPTION_EXPIRED', { expiresAt: '2027-01-01T03:00:00Z' });
  expect(describeError(error, { timeZone: 'Asia/Ho_Chi_Minh' })).toEqual({
    key: 'Gói StayFlow của cơ sở đã hết hạn lúc {0}. Vui lòng liên hệ quản lý khách sạn.',
    values: ['10:00 01/01/2027'],
  });
  expect(describeError(error, { timeZone: 'Asia/Seoul' }).values).toEqual(['12:00 01/01/2027']);
  expect(describeError(error).key).toBe('Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.');
  expect(describeError(http(403, 'SUBSCRIPTION_EXPIRED', { expiresAt: 'soon' }), { timeZone: 'Asia/Seoul' }).key).toBe(
    'Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.',
  );
});

import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { intlLocale, translate, type Message } from '@repo/shared/i18n';
import { getLocale, setLocale } from '../platform';
import { formatDateTime } from './date-time';
import { requestError } from './request-error';
import { consoleI18n, consoleNamespace } from '../i18n';

it('explains the Owner organization conflict in vi, en and ko', () => {
  const detail = requestError(
    new ApiRequestError({ kind: 'http', status: 409, code: 'PROPERTY_OWNER_AGENCY_MISMATCH', message: 'internal' }),
  );
  const expected = {
    vi: 'Các khách sạn chưa xóa của cùng một chủ phải thuộc cùng một tổ chức Agency. Vui lòng kiểm tra tổ chức đang quản lý.',
    en: 'All non-deleted hotels of an Owner must belong to the same Agency organization. Please check the managing organization.',
    ko: '동일 소유자의 삭제되지 않은 모든 호텔은 같은 Agency 조직에 속해야 합니다. 관리 조직을 확인해 주세요.',
  };
  for (const locale of ['vi', 'en', 'ko'] as const) {
    expect(translate(consoleI18n, consoleNamespace, detail.key, [], locale)).toBe(expected[locale]);
  }
});

/** Same shape as a feature error that carries its own copy, e.g. `SupportSubmissionError`. */
class CarriedError extends Error {
  constructor(readonly detail: Message) {
    super(detail.key);
  }
}

const http = (
  status: number,
  extra: { code?: string; retryAfterSeconds?: number; params?: Record<string, string | number | boolean> } = {},
) => new ApiRequestError({ kind: 'http', status, message: 'Backend wording', ...extra });

it('describes failures by code and status, never by the backend or exception text', () => {
  expect(requestError(http(400, { code: 'ACTION_VERIFICATION_FAILED' })).key).toBe(
    'Mã xác minh không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.',
  );
  expect(requestError(http(401, { code: 'ACTION_VERIFICATION_REQUIRED' })).key).toBe(
    'Thao tác này cần xác minh bằng mã gửi tới email của bạn.',
  );
  expect(requestError(http(429, { retryAfterSeconds: 30 }))).toEqual({
    key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.',
    values: [30],
  });
  expect(requestError(http(403)).key).toBe('Bạn không có quyền thực hiện thao tác này.');
  expect(requestError(new ApiRequestError({ kind: 'network', message: 'offline' })).key).toBe(
    'Không kết nối được máy chủ. Vui lòng thử lại.',
  );
  expect(requestError(new Error('Something internal')).key).toBe('Chưa thể hoàn tất thao tác. Vui lòng thử lại.');
});

it('chooses copy by backend code and fills its params', () => {
  const coded = (status: number, code: string, params?: Record<string, string | number | boolean>) =>
    new ApiRequestError({ kind: 'http', status, message: 'Backend wording', code, ...(params ? { params } : {}) });
  expect(requestError(coded(409, 'AGENCY_TRANSFER_REQUIRED'))).toEqual({
    key: 'Vui lòng chọn một đối tác đang hoạt động để tiếp nhận khách hàng trước.',
  });
  expect(requestError(coded(409, 'SUPPORT_TRIAL_ALREADY_CLAIMED', { holder: 'Agency Biển Xanh' }))).toEqual({
    key: '{0} đã nhận đăng ký dùng thử này.',
    values: ['Agency Biển Xanh'],
  });
  expect(requestError(coded(409, 'SUPPORT_TRIAL_ALREADY_CLAIMED'))).toEqual({
    key: 'Đăng ký dùng thử này đã có đối tác khác nhận.',
  });
  expect(requestError(coded(400, 'SUPPORT_TOO_MANY_ATTACHMENTS', { max: 5 }))).toEqual({
    key: 'Chỉ được đính kèm tối đa {0} tệp.',
    values: [5],
  });
  expect(requestError(coded(429, 'PROPERTY_VERIFICATION_COOLDOWN', { retryAfterSeconds: 45 }))).toEqual({
    key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.',
    values: [45],
  });
  expect(requestError(coded(409, 'INVENTORY_ORDER_CASH_PENDING', { amount: 45000 }))).toEqual({
    key: 'Buồng phòng đang giữ tiền của đơn này. Lễ tân cần nhận tiền trước khi hủy đơn.',
  });
  expect(requestError(coded(400, 'PRICING_OVERNIGHT_OUT_OF_WINDOW', { startTime: '22:00', endTime: '12:00' }))).toEqual(
    {
      key: 'Giá qua đêm chỉ áp dụng một đêm, nhận từ {0} và trả trước {1} hôm sau. Hãy chọn giá theo ngày.',
      values: ['22:00', '12:00'],
    },
  );
  expect(requestError(coded(400, 'PRICING_OVERNIGHT_OUT_OF_WINDOW')).key).toBe(
    'Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.',
  );
  expect(requestError(coded(409, 'FINANCE_SHIFT_CASH_INSUFFICIENT', { available: 0 }))).toEqual({
    key: 'Tiền mặt trong ca thu ngân không đủ để chi khoản này.',
  });
  // Generic per-context codes keep the status copy.
  expect(requestError(coded(409, 'PROPERTY_CONFLICT')).key).toBe(
    'Dữ liệu đã thay đổi hoặc đang được sử dụng. Vui lòng làm mới và kiểm tra lại.',
  );
});

it('shows the copy a feature error carries, such as a support submission', () => {
  expect(requestError(new CarriedError({ key: 'Tối đa 5 tệp đính kèm.' }))).toEqual({
    key: 'Tối đa 5 tệp đính kèm.',
  });
});

it('explains back-office failures by their finance, inventory and e-invoice codes', () => {
  const coded = (status: number, code: string, params?: Record<string, string | number | boolean>) =>
    new ApiRequestError({ kind: 'http', status, message: 'Backend wording', code, ...(params ? { params } : {}) });
  expect(requestError(coded(409, 'FINANCE_SETTLE_EXCEEDS_BALANCE')).key).toBe('Số tiền thanh toán vượt quá số còn nợ.');
  expect(requestError(coded(409, 'BILLING_OTA_COLLECT_NEEDS_OTA_BOOKING')).key).toBe(
    'OTA thu hộ chỉ dùng cho đặt phòng đến từ OTA.',
  );
  expect(requestError(coded(409, 'BILLING_RECEIVABLE_EXCEEDS_BALANCE', { balance: 0 })).key).toBe(
    'Số tiền ghi công nợ vượt quá số còn phải thu.',
  );
  expect(requestError(coded(400, 'FINANCE_GROUP_OWNED')).key).toBe(
    'Nhóm này do nghiệp vụ khác ghi nhận nên không lập phiếu tay được.',
  );
  expect(requestError(coded(400, 'FINANCE_GROUP_DIRECTION_MISMATCH')).key).toBe(
    'Nhóm không khớp với loại phiếu thu hoặc chi.',
  );
  expect(requestError(coded(409, 'PROPERTY_PMS_NATIVE_MONEY_OPEN')).key).toBe(
    'Còn việc chưa xử lý xong trong StayFlow, không thể chuyển sang PMS ngoài.',
  );
  expect(requestError(coded(409, 'INVENTORY_STOCK_NEGATIVE')).key).toBe('Tồn kho không đủ cho thao tác này.');
  expect(requestError(coded(400, 'REPORTING_ANALYTICS_RANGE_TOO_LONG', { field: 'to', maxDays: 366 })).key).toBe(
    'Chọn tối đa 1 năm mỗi lần xem.',
  );
  expect(requestError(coded(400, 'REPORTING_ANALYTICS_RANGE_ORDER', { field: 'from' })).key).toBe(
    'Thời điểm bắt đầu phải trước thời điểm kết thúc.',
  );
  expect(requestError(coded(400, 'REPORTING_ANALYTICS_RANGE_FUTURE', { field: 'to' })).key).toBe(
    'Chưa xem được ngày chưa tới. Hãy chọn đến hết hôm nay.',
  );
  expect(requestError(coded(409, 'REPORTING_PMS_MODE_EXTERNAL')).key).toBe(
    'Khách sạn đang dùng PMS bên ngoài nên StayFlow không có sổ thu chi để phân tích dòng tiền.',
  );
  expect(requestError(coded(409, 'EINVOICE_PMS_MODE_EXTERNAL'))).toEqual(
    requestError(coded(409, 'FINANCE_PMS_MODE_EXTERNAL')),
  );
  expect(requestError(coded(400, 'EINVOICE_INVALID_TAX_CODE', { field: 'buyerTaxCode' })).key).toBe(
    'Mã số thuế phải gồm 10 chữ số, hoặc 10 chữ số kèm mã chi nhánh (0101234567-001).',
  );
  expect(requestError(coded(400, 'EINVOICE_INVALID_INPUT', { field: 'buyerEmail' })).key).toBe(
    'Email người mua không hợp lệ.',
  );
  expect(requestError(coded(400, 'EINVOICE_INVALID_INPUT', { field: 'note' })).key).toBe(
    'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  );
  expect(requestError(coded(429, 'EINVOICE_VERIFICATION_COOLDOWN', { retryAfterSeconds: 20 }))).toEqual({
    key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.',
    values: [20],
  });
  expect(requestError(coded(503, 'EINVOICE_UNAVAILABLE')).key).toBe(
    'Máy chủ chưa sẵn sàng dùng thông tin kết nối MISA. Vui lòng liên hệ quản trị viên.',
  );
});

it('names the MISA step that refused an e-invoice and keeps the general copy for the rest', () => {
  const misa = (status: number, code: string, providerCode?: string) =>
    new ApiRequestError({
      kind: 'http',
      status,
      message: 'Backend wording',
      code,
      ...(providerCode ? { params: { providerCode } } : {}),
    });
  const catalog =
    'Ký hiệu và mẫu số của hóa đơn không có trong danh sách MISA cấp cho khách sạn. Hãy bấm Kiểm tra kết nối trong tab Kết nối MISA, chọn Dùng ký hiệu này ở mẫu đúng rồi tạo hóa đơn mới.';
  expect(requestError(misa(409, 'EINVOICE_PROVIDER_NOT_CONFIGURED', 'MISA_TEMPLATE_NOT_AVAILABLE')).key).toBe(catalog);
  expect(requestError(misa(502, 'EINVOICE_PROVIDER_ERROR', 'MISA_WEBAPP_TEMPLATE_NOT_FOUND')).key).toBe(catalog);
  expect(requestError(misa(409, 'EINVOICE_PROVIDER_NOT_CONFIGURED', 'MISA_TEMPLATE_REQUIRED')).key).toBe(
    'Hóa đơn chưa có ký hiệu hoặc mẫu số. Hãy nhập trong Cấu hình khách sạn rồi tạo hóa đơn mới.',
  );
  expect(requestError(misa(502, 'EINVOICE_PROVIDER_ERROR', 'MISA_CONNECTION_FAILED')).key).toBe(
    'Không kết nối được tới MISA. Vui lòng thử lại sau ít phút.',
  );
  expect(requestError(misa(409, 'EINVOICE_PROVIDER_NOT_CONFIGURED', 'MISA_PROVIDER_DISABLED')).key).toBe(
    'Khách sạn chưa kết nối MISA hoặc kết nối đang tắt.',
  );
  // MISA's own refusal codes pass through as `providerCode`; their wording is never shown.
  expect(requestError(misa(502, 'EINVOICE_PROVIDER_ERROR', 'InvalidTaxCode')).key).toBe(
    'MISA từ chối hoặc chưa phản hồi. Vui lòng thử lại sau.',
  );
  expect(requestError(misa(502, 'EINVOICE_PROVIDER_ERROR', 'constructor')).key).toBe(
    'MISA từ chối hoặc chưa phản hồi. Vui lòng thử lại sau.',
  );
  expect(requestError(misa(502, 'EINVOICE_PROVIDER_ERROR')).key).toBe(
    'MISA từ chối hoặc chưa phản hồi. Vui lòng thử lại sau.',
  );
});

it('explains manual booking, check-in, payment and policy refusals by their codes', () => {
  const coded = (status: number, code: string, params?: Record<string, string | number | boolean>) =>
    new ApiRequestError({ kind: 'http', status, message: 'Backend wording', code, ...(params ? { params } : {}) });
  expect(requestError(coded(409, 'BOOKING_ROOM_NOT_AVAILABLE', { reasons: 'OCCUPIED,BLOCKED' })).key).toBe(
    'Phòng đã có khách hoặc đang khóa trong khoảng thời gian này.',
  );
  expect(requestError(coded(409, 'BOOKING_ROOM_NOT_READY')).key).toBe('Phòng chưa sẵn sàng đón khách.');
  expect(requestError(coded(400, 'BOOKING_CHECK_IN_IN_PAST', { field: 'checkIn' })).key).toBe(
    'Giờ nhận phòng không được ở quá khứ.',
  );
  expect(requestError(coded(409, 'PRICING_RATE_MISSING', { roomTypeId: 'type-1' })).key).toBe(
    'Hạng phòng chưa có giá nên chưa đặt được.',
  );
  expect(requestError(coded(409, 'BOOKING_INVALID_STATE', { status: 'HOLD', reason: 'HOLD_EXPIRED' })).key).toBe(
    'Đặt phòng giữ chỗ đã hết hạn.',
  );
  expect(
    requestError(
      coded(409, 'BOOKING_INVALID_STATE', { status: 'CONFIRMED', reason: 'BEFORE_ARRIVAL', arrivalDate: '2026-10-05' }),
    ).key,
  ).toBe('Chưa đến ngày nhận phòng của đặt phòng này.');
  expect(requestError(coded(409, 'BOOKING_INVALID_STATE', { status: 'CANCELLED' })).key).toBe(
    'Đặt phòng không còn ở trạng thái phù hợp. Vui lòng làm mới.',
  );
  expect(requestError(coded(409, 'BOOKING_INVALID_STATE', { status: 'NO_SHOW', reason: 'REINSTATE_CLOSED' })).key).toBe(
    'Đã qua ngày làm việc của lần không đến nên không thể khôi phục đặt phòng.',
  );
  expect(requestError(coded(409, 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED', { amount: 200000 })).key).toBe(
    'Có phụ thu nhận phòng sớm. Hãy chọn áp dụng hoặc bỏ qua.',
  );
  expect(requestError(coded(409, 'BOOKING_EXTENSION_REQUIRED')).key).toBe(
    'Khách đã ở quá giờ trả phòng. Hãy gia hạn lưu trú trước khi tiếp tục.',
  );
  expect(requestError(coded(409, 'BILLING_FOLIO_CLOSED')).key).toBe('Chi phí này đã đóng.');
  expect(requestError(coded(409, 'BILLING_ADJUSTMENT_NOT_ALLOWED', { maxReduction: 5000 })).key).toBe(
    'Chỉ được giảm thêm tối đa {0}, bằng phần tiền phòng còn lại.',
  );
  expect(requestError(coded(409, 'BILLING_ADJUSTMENT_NOT_ALLOWED', { maxReduction: 0 })).key).toBe(
    'Không còn tiền phòng để giảm trong chi phí này.',
  );
  expect(requestError(coded(409, 'BILLING_ADJUSTMENT_NOT_ALLOWED', { status: 'CLOSED' })).key).toBe(
    'Không thể điều chỉnh chi phí này.',
  );
  expect(requestError(coded(409, 'BILLING_FOLIO_REQUIRED')).key).toBe(
    'Đặt phòng này có nhiều bảng chi phí. Hãy mở đúng chi phí cần xử lý rồi thử lại.',
  );
  expect(requestError(coded(409, 'BILLING_ORDER_ROOM_REQUIRED')).key).toBe(
    'Đặt phòng có nhiều phòng. Hãy chọn phòng tính tiền dịch vụ này.',
  );
  expect(requestError(coded(409, 'BILLING_PAYMENT_NOT_ALLOWED', { status: 'CANCELLED', balance: 0 })).key).toBe(
    'Đặt phòng đã hủy hoặc khách không đến chỉ thu tối đa số tiền còn nợ.',
  );
  expect(requestError(coded(409, 'BILLING_PAYMENT_NOT_ALLOWED', { status: 'HOLD', reason: 'HOLD_EXPIRED' })).key).toBe(
    'Đặt phòng giữ chỗ đã hết hạn.',
  );
  expect(requestError(coded(409, 'BILLING_PAYMENT_NOT_ALLOWED', { status: 'HOLD' })).key).toBe(
    'Đặt phòng này không nhận thanh toán.',
  );
  expect(requestError(coded(409, 'BOOKING_PMS_MODE_EXTERNAL'))).toEqual(
    requestError(coded(409, 'BILLING_PMS_MODE_EXTERNAL')),
  );
  expect(requestError(coded(409, 'CONFIGURATION_STALE_VERIFICATION')).key).toBe(
    'Dữ liệu đã thay đổi sau khi xác minh. Vui lòng xác minh lại.',
  );
  expect(requestError(coded(429, 'STAFF_VERIFICATION_COOLDOWN', { retryAfterSeconds: 42 }))).toEqual({
    key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.',
    values: [42],
  });
});

it('tells an unknown route or a server fault apart from a lost session', () => {
  const coded = (status: number, code: string) =>
    new ApiRequestError({ kind: 'http', status, message: 'Backend wording', code });
  const incompatible = 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ quản trị viên.';
  expect(requestError(coded(404, 'NOT_FOUND')).key).toBe(incompatible);
  expect(requestError(coded(405, 'METHOD_NOT_ALLOWED')).key).toBe(incompatible);
  expect(requestError(coded(406, 'NOT_ACCEPTABLE')).key).toBe(incompatible);
  expect(requestError(coded(415, 'UNSUPPORTED_MEDIA_TYPE')).key).toBe(incompatible);
  expect(
    requestError(
      new ApiRequestError({
        kind: 'http',
        status: 413,
        message: 'Backend wording',
        code: 'PAYLOAD_TOO_LARGE',
        params: { maxBytes: 50 * 1024 * 1024 },
      }),
    ),
  ).toEqual({ key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [50] });
  expect(requestError(coded(413, 'PAYLOAD_TOO_LARGE'))).toEqual({ key: 'Tệp quá lớn.' });
  expect(requestError(coded(500, 'INTERNAL_ERROR')).key).toBe(
    'Máy chủ gặp sự cố. Vui lòng thử lại sau hoặc liên hệ quản trị viên.',
  );
});

it('words a 401 on a plain read as an expired session and keeps the code wording for verification (R7-console-09)', () => {
  const expired = new ApiRequestError({ kind: 'http', status: 401, message: 'x', code: 'AUTHENTICATION_FAILED' });
  expect(requestError(expired).key).toBe('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  expect(requestError(http(401)).key).toBe('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  expect(requestError(expired, { verification: true }).key).toBe(
    'Mã xác minh hoặc phiên đăng nhập không còn hợp lệ. Hãy yêu cầu mã mới; đăng nhập lại nếu lỗi tiếp tục.',
  );
  // A refused code keeps its own copy whatever the request.
  expect(requestError(http(401, { code: 'ACTION_VERIFICATION_FAILED' })).key).toBe(
    'Mã xác minh không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.',
  );
});

it('asks reception to review a changed booking quote before confirming again', () => {
  expect(requestError(http(409, { code: 'BOOKING_PRICE_CHANGED' })).key).toBe(
    'Giá hoặc thanh toán vừa thay đổi. Vui lòng xem lại số tiền trước khi xác nhận.',
  );
});

it('explains duplicate invoice identity and the separate business-day closure recovery', () => {
  expect(requestError(http(409, { code: 'EINVOICE_DUPLICATE_NUMBER' })).key).toBe(
    'Số hóa đơn đã được ghi nhận. Kiểm tra lại mẫu số, ký hiệu và số hóa đơn trên MISA.',
  );
  expect(requestError(http(409, { code: 'FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED' })).key).toBe(
    'Ngày kinh doanh trước chưa chốt. Nhờ người có quyền chốt ngày trên Console, rồi thử mở ca lại.',
  );
});

it('explains a monetary aggregate overflow without mislabeling it as stale data', () => {
  expect(requestError(http(409, { code: 'FINANCE_AMOUNT_OVERFLOW' })).key).toBe(
    'Tổng tiền vượt phạm vi hệ thống hỗ trợ. Kiểm tra các khoản tiền hoặc thu hẹp kỳ báo cáo.',
  );
});

it('explains why a booking voucher cannot be applied', () => {
  for (const [code, key] of [
    ['PRICING_VOUCHER_NOT_FOUND', 'Không tìm thấy mã voucher.'],
    ['PRICING_VOUCHER_INACTIVE', 'Voucher đang ngừng áp dụng.'],
    ['PRICING_VOUCHER_NOT_STARTED', 'Voucher chưa đến thời gian áp dụng.'],
    ['PRICING_VOUCHER_EXPIRED', 'Voucher đã hết hạn.'],
    ['PRICING_VOUCHER_QUOTA_EXCEEDED', 'Voucher đã hết lượt sử dụng.'],
  ])
    expect(requestError(http(409, { code })).key).toBe(key);
  expect(
    requestError(
      new ApiRequestError({
        kind: 'http',
        status: 409,
        code: 'PRICING_VOUCHER_MIN_SPEND',
        message: 'Minimum spend',
        params: { minSpend: 1000000 },
      }),
    ),
  ).toEqual({ key: 'Tiền phòng chưa đạt giá trị tối thiểu {0} VND.', values: [1000000] });
});

it('distinguishes a required work shift from a genuine permission refusal', () => {
  expect(requestError(http(403, { code: 'WORK_SHIFT_REQUIRED' })).key).toBe(
    'Bạn đang ngoài ca. Bắt đầu ca làm việc trước khi thực hiện thao tác này.',
  );
  expect(requestError(http(403)).key).not.toContain('ngoài ca');
});

it('distinguishes assistant failures before generic HTTP fallback without exposing server text', () => {
  expect(requestError(http(409, { code: 'CHAT_REQUEST_IN_PROGRESS' })).key).toBe(
    'Câu hỏi này vẫn đang được xử lý. Vui lòng chờ một lát.',
  );
  expect(requestError(http(409, { code: 'CHAT_REQUEST_FAILED' })).key).toBe(
    'Lượt trả lời trước đã thất bại. Bạn có thể gửi lại câu hỏi.',
  );
  expect(requestError(http(429, { code: 'CHAT_QUOTA_EXCEEDED' })).key).toBe(
    'Hạn mức AI còn lại không đủ cho yêu cầu này.',
  );
  expect(requestError(http(429, { code: 'CHAT_RATE_LIMIT' })).key).toBe(
    'Bạn gửi câu hỏi quá nhanh. Vui lòng chờ một phút rồi gửi tiếp.',
  );
  expect(requestError(http(422, { code: 'CHAT_UNSUPPORTED_FACT' })).key).toBe(
    'Trợ lý chưa xác minh được số liệu trong câu trả lời nên chưa hiển thị kết quả.',
  );
});

it('assistant delivery failures have safe actionable copy even for unknown codes', () => {
  expect(requestError(http(504, { code: 'CHAT_RESPONSE_TIMEOUT' })).key).toContain('cùng lượt gửi');
  expect(requestError(http(503, { code: 'CHAT_STREAM_INTERRUPTED' })).key).toContain('cùng lượt gửi');
  expect(requestError(http(503, { code: 'CHAT_NEW_UNKNOWN_ERROR' })).key).toBe(
    'Trợ lý tạm thời gặp lỗi xử lý. Vui lòng thử lại sau.',
  );
  expect(requestError(http(400, { code: 'CHAT_SENSITIVE_INPUT' })).key).toContain('bỏ thông tin đó');
});

it('distinguishes a missing plan feature from personal authorization and off-duty failures', () => {
  const error = new ApiRequestError({
    kind: 'http',
    status: 403,
    code: 'SUBSCRIPTION_FEATURE_UNAVAILABLE',
    message: 'internal',
  });
  expect(requestError(error).key).toBe(
    'Gói hiện tại chưa bao gồm tính năng này. Liên hệ Agency hoặc StayFlow để được hỗ trợ.',
  );
});

it('tells Owner and Agency to contact StayFlow when a plan is missing or expired', () => {
  expect(requestError(http(403, { code: 'SUBSCRIPTION_REQUIRED' })).key).toBe(
    'Cơ sở chưa có gói sử dụng. Vào Chọn gói để gửi yêu cầu qua Agency.',
  );
  expect(requestError(http(403, { code: 'SUBSCRIPTION_EXPIRED' })).key).toBe(
    'Gói StayFlow của cơ sở đã hết hạn. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.',
  );
  expect(requestError(http(403, { code: 'SUBSCRIPTION_EXPIRED', params: { expiresAt: 'not a date' } })).key).toBe(
    'Gói StayFlow của cơ sở đã hết hạn. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.',
  );
});

it('names when an expired plan locked, in the active language', () => {
  const expiresAt = '2027-01-01T03:00:00Z';
  const previous = getLocale();
  try {
    for (const locale of ['vi', 'ko'] as const) {
      setLocale(locale);
      expect(requestError(http(403, { code: 'SUBSCRIPTION_EXPIRED', params: { expiresAt } }))).toEqual({
        key: 'Gói StayFlow của cơ sở đã hết hạn lúc {0}. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.',
        values: [formatDateTime(expiresAt, intlLocale(locale))],
      });
    }
    expect(formatDateTime(expiresAt, intlLocale('vi'))).not.toBe(formatDateTime(expiresAt, intlLocale('ko')));
  } finally {
    setLocale(previous);
  }
});

it('maps subscription conflict and precise capacity params without falling back to the generic 409 message', () => {
  expect(requestError(http(409, { code: 'SUBSCRIPTION_CONFLICT' })).key).toBe(
    'Cấu hình gói vừa thay đổi. Tải lại cấu hình và thử lại.',
  );
  const detail = requestError(
    http(409, { code: 'SUBSCRIPTION_CAPACITY_EXCEEDED', params: { resource: 'rooms', used: 30, limit: 20 } }),
  );
  expect(detail).toEqual({ key: 'Cơ sở đang có {0} phòng, gói này tối đa {1}.', values: [30, 20] });
  for (const locale of ['vi', 'en', 'ko'] as const) {
    expect(translate(consoleI18n, consoleNamespace, detail.key, detail.values ?? [], locale)).toContain('30');
    expect(translate(consoleI18n, consoleNamespace, detail.key, detail.values ?? [], locale)).toContain('20');
  }
});

it('words an empty place of the plan with the number of hotels the plan needs in every language', () => {
  const detail = requestError(
    http(409, { code: 'SUBSCRIPTION_COVERAGE_INCOMPLETE', params: { resource: 'coverage', used: 1, limit: 2 } }),
  );
  expect(detail).toEqual({ key: 'Gói này dùng được cho {0} cơ sở. Hãy chọn đủ {0} cơ sở.', values: [2] });
  expect(translate(consoleI18n, consoleNamespace, detail.key, detail.values ?? [], 'vi')).toBe(
    'Gói này dùng được cho 2 cơ sở. Hãy chọn đủ 2 cơ sở.',
  );
  expect(translate(consoleI18n, consoleNamespace, detail.key, detail.values ?? [], 'en')).toBe(
    'This plan covers 2 properties. Select all 2 properties.',
  );
  expect(requestError(http(409, { code: 'SUBSCRIPTION_COVERAGE_INCOMPLETE' })).key).toBe(
    'Hãy chọn đủ số cơ sở mà gói này dùng được.',
  );
});

it('words every refusal of the Excel import in plain Vietnamese, with the limit or column the backend names', () => {
  expect(requestError(http(409, { code: 'DATA_IMPORT_TOO_MANY_ROWS', params: { limit: 1000 } }))).toEqual({
    key: 'File có quá nhiều dòng. Mỗi lần nhập tối đa {0} dòng.',
    values: [1000],
  });
  expect(requestError(http(409, { code: 'DATA_IMPORT_TOO_MANY_ROWS' })).key).toBe('File có quá nhiều dòng.');
  expect(
    requestError(
      http(422, { code: 'DATA_IMPORT_TEMPLATE_COLUMN_MISSING', params: { sheet: 'Phòng', column: 'Mã phòng' } }),
    ),
  ).toEqual({ key: 'Sheet {0} thiếu cột {1}. Hãy dùng đúng file mẫu.', values: ['Phòng', 'Mã phòng'] });
  const unavailable = requestError(http(503, { code: 'DATA_IMPORT_UNDERSTANDING_UNAVAILABLE' }));
  for (const locale of ['vi', 'en', 'ko'] as const)
    expect(translate(consoleI18n, consoleNamespace, unavailable.key, unavailable.values ?? [], locale)).not.toBe('');
  expect(translate(consoleI18n, consoleNamespace, unavailable.key, [], 'vi')).toContain('Tự nhập vào file mẫu');
  const notAllowed = requestError(http(403, { code: 'DATA_IMPORT_SHEET_NOT_ALLOWED', params: { sheet: 'ITEMS' } }));
  for (const locale of ['vi', 'en', 'ko'] as const)
    expect(translate(consoleI18n, consoleNamespace, notAllowed.key, [], locale)).not.toBe('');
  expect(translate(consoleI18n, consoleNamespace, notAllowed.key, [], 'vi')).toContain('khoản hoặc gói');
});

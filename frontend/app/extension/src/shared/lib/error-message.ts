import { useCallback } from 'react';
import {
  ApiRequestError,
  clockTime,
  isApiErrorCode,
  nonBlankText,
  passwordLengthRange,
  positiveNumber,
  retryAfterSeconds,
  uploadLimitMegabytes,
  type ApiErrorCode,
  type ApiErrorParams,
} from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { formatMoney } from '@repo/shared/lib';
import { formatBusinessDate, formatStayTime } from './booking-labels';
import { useHotelTimeZone } from './hotel-time-zone';
import { getUiDateLocale, translateMessage, useUiLanguage } from './ui-language';

/** Business packages attach their own copy to an error as `detail: Message`. */
function errorDetail(error: unknown): Message | null {
  const detail: unknown = error instanceof Error && 'detail' in error ? error.detail : null;
  return typeof detail === 'object' && detail !== null && typeof (detail as Message).key === 'string'
    ? (detail as Message)
    : null;
}

/** Where the error is shown: [timeZone] is the active hotel's zone, absent outside a hotel. */
export interface ErrorContext {
  timeZone?: string | null;
}

const cooldown = (params: ApiErrorParams): Message | null => {
  const seconds = retryAfterSeconds(params);
  return seconds === null ? null : { key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.', values: [seconds] };
};
const passwordLength = (params: ApiErrorParams): Message | null => {
  const range = passwordLengthRange(params);
  return range ? { key: 'Mật khẩu phải có từ {0} đến {1} ký tự.', values: [range.min, range.max] } : null;
};
const tooLarge = (params: ApiErrorParams): Message => {
  const limit = uploadLimitMegabytes(params);
  return limit === null
    ? { key: 'Tệp quá lớn.' }
    : { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [limit] };
};
const tooMany = (params: ApiErrorParams): Message | null => {
  const max = positiveNumber(params.max);
  return max ? { key: 'Chỉ được đính kèm tối đa {0} tệp.', values: [max] } : null;
};
const unsupportedFile = 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.';
/** The fallback codes for a route, method or media type this build expects but the server does not offer. */
const incompatibleServer =
  'Ứng dụng chưa tương thích với máy chủ. Vui lòng cập nhật ứng dụng hoặc liên hệ quản trị viên.';
const staleVerification = 'Dữ liệu đã thay đổi sau khi xác minh. Vui lòng xác minh lại.';
const inactiveItem = 'Mục này hoặc mục liên quan đang ngừng hoạt động.';
const supportState = 'Yêu cầu hỗ trợ không còn ở trạng thái phù hợp. Vui lòng làm mới.';
const shiftDuration = 'Vui lòng chọn thời lượng ca làm hợp lệ.';
const closedChannel = 'Kênh không còn nhận tin nhắn.';
const overnightWindow = (params: ApiErrorParams): Message => {
  const start = clockTime(params.startTime);
  const end = clockTime(params.endTime);
  return start && end
    ? {
        key: 'Giá qua đêm chỉ áp dụng một đêm, nhận từ {0} và trả trước {1} hôm sau. Hãy chọn giá theo ngày.',
        values: [start, end],
      }
    : { key: 'Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.' };
};

/** A money param as the reader's VND amount; a zero or missing amount drops the slot. */
const money = (value: unknown) => {
  const amount = positiveNumber(value);
  return amount ? formatMoney(amount, getUiDateLocale()) : null;
};
const withAmount =
  (param: string, key: string, fallback: string) =>
  (params: ApiErrorParams): Message => {
    const amount = money(params[param]);
    return amount ? { key, values: [amount] } : { key: fallback };
  };
/** CI-05: why a reverse check-in was refused; null for every other booking state refusal. */
const reverseCheckInRefusal = (params: ApiErrorParams): Message | null => {
  switch (params.reason) {
    case 'REVERSE_CLOSED':
      return { key: 'Chỉ hủy nhận phòng được trong ngày làm việc đã nhận phòng.' };
    case 'CHECKOUT_REQUESTED':
      return { key: 'Khách đã yêu cầu trả phòng này. Hãy xử lý hoặc hủy yêu cầu trả phòng trước.' };
    case 'EINVOICE_ISSUED':
      return { key: 'Đặt phòng đã có hóa đơn điện tử phát hành nên không thể hủy nhận phòng.' };
    case 'FOLIO_POSTED': {
      const charges = typeof params.postedCharges === 'number' ? params.postedCharges : null;
      const payments = typeof params.payments === 'number' ? params.payments : null;
      return charges !== null && payments !== null
        ? {
            key: 'Đã có {0} khoản phí và {1} khoản thanh toán ghi vào hóa đơn sau khi nhận phòng. Hãy điều chỉnh hoặc hoàn chúng trước khi hủy nhận phòng.',
            values: [charges, payments],
          }
        : {
            key: 'Đã có khoản ghi vào hóa đơn sau khi nhận phòng. Hãy điều chỉnh hoặc hoàn chúng trước khi hủy nhận phòng.',
          };
    }
    default:
      return null;
  }
};
const bookingState = (params: ApiErrorParams): Message =>
  reverseCheckInRefusal(params) ??
  (params.reason === 'HOLD_EXPIRED'
    ? { key: 'Đặt phòng giữ chỗ đã hết hạn.' }
    : params.reason === 'KEY_RETURNED'
      ? { key: 'Đã nhận lại chìa khóa. Không thể sửa phí hoặc hủy trả phòng.' }
      : params.reason === 'STAY_ENDED'
        ? { key: 'Lưu trú đã kết thúc.' }
        : params.reason === 'REINSTATE_CLOSED'
          ? { key: 'Đã qua ngày làm việc của lần không đến nên không thể khôi phục đặt phòng.' }
          : params.reason === 'BEFORE_ARRIVAL'
            ? typeof params.arrivalDate === 'string'
              ? {
                  key: 'Chỉ nhận phòng từ ngày đến {0}. Muốn khách vào sớm, hãy sửa ngày đến của đặt phòng.',
                  values: [formatBusinessDate(params.arrivalDate)],
                }
              : { key: 'Chưa đến ngày nhận phòng. Muốn khách vào sớm, hãy sửa ngày đến của đặt phòng.' }
            : params.reason === 'CHECKOUT_STARTED'
              ? {
                  key: 'Đặt phòng đang làm thủ tục trả phòng cho cả đoàn. Hãy hoàn tất hoặc hủy trả phòng ở màn Trả phòng.',
                }
              : params.reason === 'LAST_ROOM'
                ? positiveNumber(params.pendingRooms)
                  ? {
                      key: 'Đây là phòng cuối đang ở, còn {0} phòng chưa nhận. Hãy nhận phòng hoặc bỏ phòng chưa đến ở Chi tiết đặt phòng rồi dùng Trả phòng.',
                      values: [params.pendingRooms as number],
                    }
                  : { key: 'Đây là phòng cuối của đặt phòng. Hãy dùng Trả phòng để chốt hóa đơn.' }
                : params.reason === 'ROOM_PENDING'
                  ? {
                      key: 'Còn {0} phòng chưa nhận. Hãy nhận phòng hoặc bỏ phòng chưa đến ở Chi tiết đặt phòng trước khi trả phòng.',
                      values: [positiveNumber(params.pendingRooms) ?? 1],
                    }
                  : params.reason === 'CHECKOUT_NOT_INITIATED'
                    ? { key: 'Chưa bắt đầu trả phòng cho đặt phòng này. Hãy bắt đầu trả phòng trước.' }
                    : params.reason === 'CHECKOUT_FINALIZED'
                      ? { key: 'Đặt phòng đã hoàn tất trả phòng nên không thể hủy.' }
                      : { key: 'Đặt phòng không còn ở trạng thái phù hợp. Vui lòng tải lại.' });
/** The amount is absent for a desk without `billing.folio.read` (backend decision I9). */
const cashHeld = (params: ApiErrorParams): Message => {
  const amount = money(params.amount);
  const staff = nonBlankText(params.staffNames);
  if (amount && staff)
    return {
      key: 'Buồng phòng {0} đang giữ {1} của phòng này, nhận tiền trước khi trả phòng.',
      values: [staff, amount],
    };
  return staff
    ? { key: 'Buồng phòng {0} đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.', values: [staff] }
    : { key: 'Buồng phòng đang giữ tiền của phòng này, nhận tiền trước khi trả phòng.' };
};
/** Orders of the booking neither served nor cancelled still charge its folio, so checkout waits for them. */
const openOrders = (params: ApiErrorParams): Message => {
  const codes = nonBlankText(params.orderCodes);
  const count = positiveNumber(params.count);
  if (!codes) return { key: 'Phòng còn đơn dịch vụ chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.' };
  return count && count > 1
    ? {
        key: 'Còn {0} đơn dịch vụ chưa giao ({1}). Hãy giao hoặc hủy các đơn này trước khi trả phòng.',
        values: [count, codes],
      }
    : { key: 'Đơn dịch vụ {0} chưa giao. Hãy giao hoặc hủy đơn trước khi trả phòng.', values: [codes] };
};
/** A cash payout may not take more than the open shift's drawer holds; `available` may be 0. */
const drawerShort = (params: ApiErrorParams): Message =>
  typeof params.available === 'number' && params.available >= 0
    ? {
        key: 'Tiền mặt trong ca chỉ còn {0}, không đủ để chi khoản này.',
        values: [formatMoney(params.available, getUiDateLocale())],
      }
    : { key: 'Tiền mặt trong ca không đủ để chi khoản này.' };
const adjustmentLimit = (params: ApiErrorParams): Message => {
  if (params.maxReduction === undefined) return { key: 'Không thể điều chỉnh chi phí này.' };
  const amount = money(params.maxReduction);
  return amount
    ? { key: 'Chỉ được giảm thêm tối đa {0}, bằng phần tiền phòng còn lại.', values: [amount] }
    : { key: 'Không còn tiền phòng để giảm trong chi phí này.' };
};
const staleBooking = 'Đặt phòng vừa được cập nhật. Vui lòng tải lại rồi thử lại.';
const unavailableHere = 'Thao tác này chưa khả dụng cho khách sạn của bạn.';
const repeatedRequest = 'Yêu cầu này đã được gửi với nội dung khác. Vui lòng tải lại rồi thử lại.';
/** The last segment of a guest field path such as `people[1].documentNumber`. */
const guestFieldMessages: Readonly<Record<string, string>> = {
  fullName: 'Họ tên phải từ 2 đến 120 ký tự và không chứa số.',
  dateOfBirth: 'Ngày sinh bắt buộc và phải ở quá khứ.',
  ageGroup: 'Người đại diện không thể là trẻ em.',
  documentNumber: 'Số giấy tờ bắt buộc với người lớn và phải đúng loại giấy tờ.',
  documentType: 'Loại giấy tờ không khớp với quốc tịch.',
  nationality: 'Vui lòng nhập quốc tịch khi có giấy tờ.',
  address: 'Địa chỉ phải từ 5 đến 300 ký tự.',
  phone: 'Số điện thoại tối đa 20 ký tự.',
  gender: 'Giới tính không hợp lệ.',
  people: 'Cần ít nhất một người lưu trú.',
};
const guestInput = (params: ApiErrorParams): Message | null => {
  const field = nonBlankText(params.field)?.split('.').pop();
  const key = field ? guestFieldMessages[field] : undefined;
  return key ? { key } : null;
};
/** CO-09: a check-out not after the arrival, or a day-rate stay leaving on its arrival date. */
const bookingInput = (params: ApiErrorParams): Message | null =>
  params.field === 'checkOut'
    ? { key: 'Ngày trả phòng phải sau ngày nhận phòng. Khách ở trong ngày hãy tính giá theo giờ.' }
    : null;

/** Backend codes the extension can receive, with copy of their own. Unlisted codes fall back to the HTTP status. */
const codeMessages: Readonly<
  Partial<Record<ApiErrorCode, string | ((params: ApiErrorParams, context: ErrorContext) => Message | null)>>
> = {
  SUBSCRIPTION_REQUIRED: 'Cơ sở chưa được gán gói StayFlow. Vui lòng liên hệ quản lý khách sạn.',
  // The lock time is the hotel's wall clock; without the hotel's zone the copy leaves the time out.
  SUBSCRIPTION_EXPIRED: (params, { timeZone }) =>
    timeZone && typeof params.expiresAt === 'string' && !Number.isNaN(Date.parse(params.expiresAt))
      ? {
          key: 'Gói StayFlow của cơ sở đã hết hạn lúc {0}. Vui lòng liên hệ quản lý khách sạn.',
          values: [formatStayTime(params.expiresAt, timeZone)],
        }
      : { key: 'Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.' },
  SUBSCRIPTION_FEATURE_UNAVAILABLE: 'Gói hiện tại chưa bao gồm tính năng này. Vui lòng liên hệ quản lý khách sạn.',
  BILLING_BALANCE_DUE: 'Chi phí còn phải thu. Quyết toán trước khi đóng.',
  BILLING_CHARGE_ORIGIN_CONFLICT: 'Khoản phí thuộc lượt lưu trú khác. Tải lại chi tiết khoản phí.',
  BILLING_FOLIO_OPEN_SERVICE_ORDERS: 'Còn đơn dịch vụ chưa hoàn tất. Phục vụ hoặc hủy đơn trước khi trả phòng cuối.',
  BILLING_FOLIO_REQUIRED: 'Đặt phòng này có nhiều bảng chi phí. Hãy mở đúng chi phí cần xử lý rồi thử lại.',
  BILLING_FOLIO_SERVICE_CASH_PENDING:
    'Còn tiền dịch vụ nhân viên chưa bàn giao. Xác nhận nhận tiền trước khi đóng chi phí.',
  BILLING_INVOICE_SCOPE_LOCKED: 'Khoản tiền đã có hóa đơn phát hành. Không thể thay đổi phần đã xuất hóa đơn.',
  BILLING_ORDER_ROOM_REQUIRED: 'Đặt phòng có nhiều phòng. Hãy chọn phòng tính tiền dịch vụ này.',
  BILLING_RESERVATION_FOLIO_CONFLICT: 'Lưu trú đã thuộc chi phí khác. Vui lòng tải lại.',
  BILLING_RESERVATION_SETTLED: 'Phòng đã quyết toán. Không thể sửa khoản tiền đã chốt.',
  BILLING_RESERVATION_UNSETTLED:
    'Còn bảng chi phí chưa thu hoặc hoàn đủ. Quyết toán từng bảng trước khi rời khách sạn.',
  BOOKING_CONFLICT: 'Thông tin đặt phòng vừa thay đổi. Tải lại trước khi tiếp tục.',
  EINVOICE_FINANCIAL_SCOPE_INVALID: 'Chi phí của hóa đơn không còn hợp lệ. Vui lòng chọn lại.',
  INVENTORY_ORDER_RESERVATION_NOT_IN_HOUSE:
    'Khách không còn đang ở. Không thể thêm hoặc phục vụ đơn cho lượt lưu trú này.',
  INVENTORY_UNAVAILABLE: 'Chưa tải được dữ liệu dịch vụ. Thử lại khi kết nối ổn định.',
  RESERVATION_BOOKING_CHECKOUT_STARTED:
    'Đặt phòng đang có tiến trình trả phòng. Tiếp tục hoặc hủy tiến trình đó trước.',
  RESERVATION_CHARGES_PENDING: 'Phí trả phòng chưa được xác nhận. Xem và lưu phí trước khi tiếp tục.',
  RESERVATION_CHECKOUT_FINALIZED: 'Lượt lưu trú đã hoàn tất trả phòng. Tải lại trạng thái mới nhất.',
  RESERVATION_CHECKOUT_NOT_ACTIVE: 'Chưa có yêu cầu trả phòng đang mở. Tải lại hoặc bắt đầu trả phòng.',
  RESERVATION_CHECKOUT_STARTED: 'Lượt lưu trú đang trả phòng. Tiếp tục hoặc hủy trả phòng trước khi thay đổi.',
  RESERVATION_CODE_UNAVAILABLE: 'Chưa cấp được mã lưu trú. Thử lại sau ít phút.',
  RESERVATION_IDEMPOTENCY_CONFLICT:
    'Yêu cầu này đã được dùng cho nội dung khác. Kiểm tra kết quả trước khi gửi yêu cầu mới.',
  RESERVATION_INSPECTION_PENDING:
    'Đang chờ kiểm tra phòng. Tiếp tục khi buồng phòng hoàn tất hoặc xác nhận tự kiểm tra nếu có quyền.',
  RESERVATION_NOT_IN_HOUSE: 'Lượt lưu trú không còn đang ở. Tải lại để xem trạng thái hiện tại.',
  RESERVATION_PMS_EXTERNAL_NO_FOLIO:
    'Khách sạn dùng PMS bên ngoài: tiền phòng, phụ phí và tài khoản ghi ở PMS đó, không ghi ở StayFlow.',
  RESERVATION_STALE: 'Lưu trú vừa được thay đổi ở nơi khác. Tải lại rồi thực hiện lại thao tác.',
  RESERVATION_UNAVAILABLE: 'Chưa kết nối được quản lý lưu trú. Kiểm tra kết nối rồi thử lại.',
  OTP_COOLDOWN: cooldown,
  ACTION_VERIFICATION_COOLDOWN: cooldown,
  ACTION_VERIFICATION_FAILED: 'Mã xác minh không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu mã mới để xác nhận thao tác.',
  PROPERTY_VERIFICATION_COOLDOWN: cooldown,
  CONFIGURATION_VERIFICATION_COOLDOWN: cooldown,
  STAFF_VERIFICATION_COOLDOWN: cooldown,
  INVALID_PASSWORD: passwordLength,
  STAFF_PASSWORD_LENGTH: passwordLength,
  TASK_READ_ONLY: 'Công việc đã kết thúc nên không thể thay đổi.',
  TASK_STALE_VERSION: 'Công việc vừa được cập nhật. Vui lòng tải lại rồi thử lại.',
  TASK_DEFERRED: 'Công việc đang tạm hoãn. Hãy tiếp tục công việc trước khi thao tác.',
  TASK_NOT_DEFERRABLE: 'Chỉ có thể tạm hoãn công việc dọn phòng định kỳ chưa kết thúc.',
  TASK_SELF_CLAIM_CLOSED: 'Công việc này không còn nhận được nữa.',
  TASK_ASSIGNMENT_NOT_OPEN: 'Công việc này hiện không thể phân công.',
  TASK_NOT_IN_PROGRESS: 'Công việc không còn ở trạng thái đang thực hiện.',
  TASK_REASON_REQUIRED: 'Vui lòng nhập lý do.',
  TASK_REASSIGN_SAME_STAFF: 'Nhân viên này đang giữ công việc. Hãy chọn người khác.',
  TASK_DELETE_OWNED: 'Công việc đã có người nhận nên không thể xóa.',
  TASK_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  TASK_MEDIA_TYPE_MISMATCH: unsupportedFile,
  TASK_MEDIA_CORRUPT: unsupportedFile,
  TASK_MEDIA_TOO_LARGE: tooLarge,
  RESERVATION_EXPIRED: 'Lưu trú đã hết hạn.',
  RESERVATION_CHECKOUT_BEFORE_CHECKIN: 'Giờ trả phòng phải sau giờ nhận phòng.',
  RESERVATION_EXPIRY_NOT_FUTURE: 'Giờ trả phòng phải ở tương lai.',
  RESERVATION_OVERLAP: 'Phòng đã có lưu trú trong khoảng thời gian này.',
  RESERVATION_ROOM_UNAVAILABLE: 'Khách sạn hoặc phòng đang ngừng hoạt động.',
  RESERVATION_CODE_INVALID: 'Mã lưu trú không hợp lệ.',
  RESERVATION_BOOKING_OWNED: 'Lưu trú này thuộc một đặt phòng. Hãy trả phòng từ đặt phòng.',
  RESERVATION_CHECKOUT_REQUIRED:
    'Lưu trú này kết thúc bằng thủ tục trả phòng hoặc khi PMS của khách sạn báo phòng bẩn.',
  RESERVATION_NATIVE_PMS_BOOKING_REQUIRED: unavailableHere,
  PROPERTY_PMS_NATIVE_MONEY_OPEN: 'Còn việc chưa xử lý xong trong StayFlow, không thể chuyển sang PMS ngoài.',
  PROPERTY_ALREADY_ACTIVE: 'Mục này đã đang hoạt động.',
  PROPERTY_ALREADY_INACTIVE: 'Mục này đã ngừng hoạt động.',
  PROPERTY_RESOURCE_INACTIVE: inactiveItem,
  PROPERTY_REFERENCE_INACTIVE: inactiveItem,
  PROPERTY_ROOM_HAS_RESERVATION: 'Phòng đang có lưu trú nên chưa thể thay đổi.',
  PROPERTY_ROOM_IN_HOUSE: 'Phòng đang có khách ở nên chưa thể chuyển sang Sẵn sàng.',
  PROPERTY_ROOM_NOT_IN_HOUSE: 'Phòng không có khách đang ở nên không thể chuyển sang Đang ở.',
  PROPERTY_ROOM_TYPE_OVERBOOKED:
    'Loại phòng đã bán đủ số phòng cho các đặt phòng sắp tới, bỏ phòng này sẽ thiếu phòng.',
  PROPERTY_RESOURCE_IN_USE: 'Mục này đang được sử dụng nên chưa thể thay đổi.',
  PROPERTY_ACCOMMODATION_STATE_UNCHANGED: 'Khách sạn đã ở trạng thái này.',
  PROPERTY_ACCOMMODATION_DELETED: 'Khách sạn đã bị xóa.',
  PROPERTY_ACCOMMODATION_INACTIVE: 'Khách sạn phải đang hoạt động mới đồng bộ PMS được.',
  PROPERTY_STALE_VERIFICATION: staleVerification,
  PROPERTY_ROOM_CAPACITY_INVALID: 'Sức chứa tiêu chuẩn và tối đa của loại phòng không hợp lệ.',
  PROPERTY_PMS_AMBIGUOUS_RESOURCE: (params) => {
    const name = nonBlankText(params.name);
    return name ? { key: 'Có nhiều mục trên PMS cùng tên “{0}”.', values: [name] } : null;
  },
  PROPERTY_PMS_RESOURCE_INACTIVE: (params) => {
    const name = nonBlankText(params.name);
    return name ? { key: 'Mục “{0}” trên PMS đang ngừng hoạt động.', values: [name] } : null;
  },
  PROPERTY_PMS_ROOM_TYPE_MISSING: (params) => {
    const type = nonBlankText(params.type);
    return type ? { key: 'Không tìm thấy loại phòng “{0}” từ PMS.', values: [type] } : null;
  },
  PROPERTY_PMS_STATUS_MISSING: 'Thiếu trạng thái phòng bắt buộc từ PMS.',
  STAFF_EMAIL_EXISTS: 'Email này đã được dùng cho nhân viên khác.',
  STAFF_EMAIL_INVALID: 'Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.',
  WORK_SHIFT_REQUIRED: 'Bạn đang ngoài ca. Bắt đầu ca làm việc trước khi thực hiện thao tác này.',
  STAFF_SHIFT_RESUME_REQUIRED: 'Vui lòng xác nhận tiếp tục ca làm hiện có.',
  STAFF_NO_SHIFT_TO_RESUME: 'Không có ca làm nào để tiếp tục. Vui lòng bắt đầu ca mới.',
  STAFF_SHIFT_DURATION_REQUIRED: shiftDuration,
  STAFF_SHIFT_DURATION_INVALID: shiftDuration,
  CONFIGURATION_SLA_INVALID: 'Nhập số phút nguyên dương; thời gian nhắc phải trước thời gian chuyển điều phối.',
  CONFIGURATION_STALE_VERIFICATION: staleVerification,
  CONFIGURATION_INSPECTION_MANAGER_REQUIRED:
    'Cần một quản lý đang hoạt động có quyền xem, nhận, hoàn thành công việc và xem bằng chứng trước khi bật kiểm tra sau dọn.',
  CONFIGURATION_UNAVAILABLE: 'Chưa kiểm tra được người phụ trách kiểm tra phòng. Vui lòng thử lại.',
  CONFIGURATION_KEY_EXISTS: 'Khóa cấu hình đã tồn tại.',
  SUPPORT_TICKET_NOT_OPEN: supportState,
  SUPPORT_TICKET_NOT_ACCEPTED: supportState,
  SUPPORT_TICKET_COMPLETED: supportState,
  SUPPORT_NO_AGENCY: 'Khách sạn chưa có Agency hỗ trợ.',
  SUPPORT_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  SUPPORT_MEDIA_TYPE_MISMATCH: unsupportedFile,
  SUPPORT_MEDIA_CORRUPT: unsupportedFile,
  SUPPORT_MEDIA_TOO_LARGE: tooLarge,
  SUPPORT_TOO_MANY_ATTACHMENTS: tooMany,
  COMMUNICATION_MESSAGE_EMPTY: 'Tin nhắn cần có nội dung hoặc tệp đính kèm.',
  COMMUNICATION_MESSAGE_TOO_LONG: (params) => {
    const max = positiveNumber(params.max);
    return max ? { key: 'Tin nhắn tối đa {0} ký tự.', values: [max] } : null;
  },
  COMMUNICATION_VOICE_CLOSED: 'Phiên thoại đã kết thúc.',
  COMMUNICATION_VOICE_UNAVAILABLE: 'Bộ đàm tạm thời không dùng được. Vui lòng thử lại sau.',
  COMMUNICATION_CHANNEL_READ_ONLY: closedChannel,
  COMMUNICATION_CHANNEL_ARCHIVED: closedChannel,
  COMMUNICATION_TASK_CHANNEL_LOCKED: 'Kênh này do công việc quản lý nên không thể thay đổi.',
  COMMUNICATION_CHANNEL_NOT_EDITABLE: 'Chỉ cập nhật được kênh nội bộ đang hoạt động.',
  COMMUNICATION_TOO_MANY_ATTACHMENTS: tooMany,
  COMMUNICATION_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  COMMUNICATION_MEDIA_TYPE_MISMATCH: unsupportedFile,
  COMMUNICATION_INVALID_MEDIA: unsupportedFile,
  COMMUNICATION_MEDIA_TOO_LARGE: tooLarge,
  BOOKING_INVALID_STATE: bookingState,
  BOOKING_INVALID_INPUT: bookingInput,
  BOOKING_STALE_VERSION: staleBooking,
  BOOKING_PRICE_CHANGED: 'Giá hoặc khoản thanh toán đã thay đổi. Vui lòng xem lại chênh lệch trước khi lưu.',
  BOOKING_PMS_MODE_EXTERNAL: unavailableHere,
  BOOKING_ROOM_NOT_AVAILABLE: 'Phòng đã có khách hoặc đang khóa trong khoảng thời gian này.',
  BOOKING_ROOM_NOT_READY: 'Phòng chưa sẵn sàng đón khách.',
  BOOKING_ROOM_CAPACITY_EXCEEDED: 'Số người vượt sức chứa tối đa của phòng.',
  BOOKING_GUEST_ALREADY_ASSIGNED: 'Khách này đã được xếp vào phòng khác của đặt phòng.',
  BOOKING_CHECK_IN_IN_PAST: 'Giờ nhận phòng không được ở quá khứ.',
  BOOKING_INSPECTION_PENDING: 'Phòng đang chờ kiểm tra buồng. Hãy chờ kiểm tra xong.',
  BOOKING_CHARGES_REQUIRED: 'Hãy ghi nhận phí phát sinh trước.',
  BOOKING_BALANCE_DUE: withAmount(
    'balance',
    'Khách còn nợ {0}. Hãy thu đủ trước khi tiếp tục.',
    'Khách còn nợ. Hãy thu đủ trước khi tiếp tục.',
  ),
  BOOKING_REFUND_DUE: (params) => {
    const overpaid = typeof params.balance === 'number' ? money(-params.balance) : null;
    return overpaid
      ? { key: 'Khách đã trả thừa {0}. Hãy hoàn tiền trước khi trả phòng.', values: [overpaid] }
      : { key: 'Khách đã trả thừa. Hãy hoàn tiền trước khi trả phòng.' };
  },
  BOOKING_KEY_NOT_RETURNED: 'Khách chưa trả chìa khóa.',
  BOOKING_EXTENSION_REQUIRED: 'Khách đã ở quá giờ trả phòng. Hãy gia hạn lưu trú trước khi đổi phòng.',
  BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED: withAmount(
    'amount',
    'Có phụ thu nhận phòng sớm {0}. Hãy chọn áp dụng hoặc bỏ qua.',
    'Có phụ thu nhận phòng sớm. Hãy chọn áp dụng hoặc bỏ qua.',
  ),
  BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED: withAmount(
    'amount',
    'Có phụ thu trả phòng muộn {0}. Hãy chọn áp dụng hoặc bỏ qua.',
    'Có phụ thu trả phòng muộn. Hãy chọn áp dụng hoặc bỏ qua.',
  ),
  BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED: 'Khách trả phòng sớm. Hãy xác nhận tính lại tiền phòng.',
  BOOKING_CHECKOUT_CASH_PENDING: cashHeld,
  BOOKING_CHECKOUT_OPEN_ROOM_ORDERS: openOrders,
  BILLING_FOLIO_CLOSED: 'Chi phí này đã đóng.',
  BILLING_PAYMENT_NOT_ALLOWED: (params) =>
    params.reason === 'HOLD_EXPIRED'
      ? { key: 'Đặt phòng giữ chỗ đã hết hạn.' }
      : { key: 'Đặt phòng này không nhận thanh toán.' },
  BILLING_ADJUSTMENT_NOT_ALLOWED: adjustmentLimit,
  BILLING_REFUND_SOURCE_UNAVAILABLE:
    'Nguồn công nợ không còn đủ tiền đã thu để hoàn. Làm mới chi phí và chọn lại nguồn.',
  BILLING_REFUND_EXCEEDS_OVERPAYMENT: withAmount(
    'overpayment',
    'Số tiền hoàn vượt quá số tiền có thể hoàn ({0}).',
    'Khách chưa trả thừa khoản nào để hoàn.',
  ),
  BILLING_TRANSFER_BALANCE_CHANGED: withAmount(
    'balance',
    'Số dư vừa thay đổi, còn {0}. Hãy kiểm tra rồi chuyển lại.',
    'Số dư vừa thay đổi. Hãy kiểm tra rồi chuyển lại.',
  ),
  BILLING_RECEIVABLE_EXCEEDS_BALANCE: withAmount(
    'balance',
    'Số tiền ghi công nợ vượt quá số còn phải thu ({0}).',
    'Không còn số dư nào để ghi công nợ.',
  ),
  BILLING_OTA_COLLECT_NEEDS_OTA_BOOKING: 'OTA thu hộ chỉ dùng cho đặt phòng đến từ OTA.',
  FINANCE_DEBT_CREDIT_EXCEEDS_REMAINING: withAmount(
    'remaining',
    'Công nợ chỉ còn {0} chưa thu nên không ghi giảm thêm được.',
    'Công nợ đã được thu nên không ghi giảm được.',
  ),
  BILLING_IDEMPOTENCY_CONFLICT: repeatedRequest,
  BILLING_PMS_MODE_EXTERNAL: unavailableHere,
  FINANCE_SHIFT_REQUIRED: 'Cần mở ca thu ngân trước khi thu tiền mặt.',
  FINANCE_AMOUNT_OVERFLOW: 'Tổng tiền vượt phạm vi hệ thống hỗ trợ. Kiểm tra các khoản tiền hoặc thu hẹp kỳ báo cáo.',
  FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED:
    'Ngày kinh doanh trước chưa chốt. Nhờ người có quyền chốt ngày trên Console, rồi thử mở ca lại.',
  FINANCE_SHIFT_OVERDUE: 'Ca thu ngân từ ngày trước chưa đóng. Hãy đóng ca rồi mở ca mới.',
  FINANCE_SHIFT_MODE_OFF: 'Khách sạn không dùng ca thu ngân.',
  FINANCE_SHIFT_ALREADY_OPEN: 'Đang có một ca thu ngân mở.',
  FINANCE_SHIFT_CASH_INSUFFICIENT: drawerShort,
  FINANCE_NEGATIVE_CASH_REQUIRES_COUNT:
    'Tiền mặt dự kiến đang âm. Hãy kiểm đếm tiền thực tế và ghi chú chênh lệch trước khi đóng ca.',
  FINANCE_DAILY_SHIFT_ALREADY_CLOSED: 'Ca thu ngân hôm nay đã đóng.',
  FINANCE_SHIFT_NOT_OPEN: 'Ca thu ngân không còn mở.',
  FINANCE_HANDOVER_MANUAL_CLOSE_REQUIRED: 'Ca giao ca phải đếm tiền và có ghi chú bàn giao.',
  FINANCE_VARIANCE_NOTE_REQUIRED: 'Tiền đếm lệch với hệ thống. Vui lòng ghi chú lý do.',
  FINANCE_INVALID_DENOMINATION: 'Mệnh giá tiền không hợp lệ.',
  FINANCE_IDEMPOTENCY_CONFLICT: repeatedRequest,
  FINANCE_STALE_VERSION: 'Ca thu ngân vừa được cập nhật. Vui lòng tải lại.',
  FINANCE_PMS_MODE_EXTERNAL: unavailableHere,
  INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE: 'Chỉ tính dịch vụ vào đặt phòng đang ở. Vui lòng tải lại.',
  INVENTORY_ORDER_INVALID_TRANSITION: 'Đơn dịch vụ không còn ở trạng thái phù hợp. Vui lòng tải lại.',
  INVENTORY_ORDER_GUEST_MANAGED: 'Đơn của khách đi theo công việc giao hàng; lễ tân chỉ có thể hủy đơn.',
  INVENTORY_ORDER_CASH_PENDING: withAmount(
    'amount',
    'Buồng phòng đang giữ {0} của đơn này. Hãy nhận tiền trước khi hủy đơn.',
    'Buồng phòng đang giữ tiền của đơn này. Hãy nhận tiền trước khi hủy đơn.',
  ),
  INVENTORY_ORDER_CASH_NOT_PENDING: 'Tiền của đơn này đã được nhận hoặc không còn chờ nộp. Vui lòng tải lại.',
  INVENTORY_ORDER_CASH_ANSWER_REQUIRED: 'Hãy xác nhận đã thu tiền mặt của khách hay chưa.',
  INVENTORY_ORDER_STOCK_SHORT: 'Mặt hàng không còn đủ số lượng cho đơn này.',
  INVENTORY_STOCK_NEGATIVE: 'Tồn kho không đủ cho đơn dịch vụ này.',
  INVENTORY_STALE_VERSION: 'Đơn dịch vụ vừa được cập nhật. Vui lòng tải lại.',
  INVENTORY_IDEMPOTENCY_CONFLICT: repeatedRequest,
  INVENTORY_PMS_MODE_EXTERNAL: unavailableHere,
  PRICING_RATE_MISSING: 'Hạng phòng chưa có giá nên chưa bán được.',
  PRICING_PMS_MODE_EXTERNAL: 'Khách sạn dùng PMS bên ngoài nên StayFlow không báo giá lưu trú.',
  PRICING_OVERNIGHT_OUT_OF_WINDOW: overnightWindow,
  PRICING_VOUCHER_NOT_FOUND: 'Không tìm thấy mã giảm giá.',
  PRICING_VOUCHER_INACTIVE: 'Mã giảm giá đang ngừng hoạt động.',
  PRICING_VOUCHER_NOT_STARTED: 'Mã giảm giá chưa đến ngày áp dụng.',
  PRICING_VOUCHER_EXPIRED: 'Mã giảm giá đã hết hạn.',
  PRICING_VOUCHER_QUOTA_EXCEEDED: 'Mã giảm giá đã hết lượt dùng.',
  PRICING_VOUCHER_MIN_SPEND: withAmount(
    'minSpend',
    'Mã giảm giá cần tổng tiền tối thiểu {0}.',
    'Tổng tiền chưa đạt mức tối thiểu của mã giảm giá.',
  ),
  GUEST_INVALID_INPUT: guestInput,
  GUEST_DUPLICATE_IDENTITY: 'Thông tin khách mâu thuẫn với hồ sơ đã có.',
  GUEST_PROFILE_PHONE_TAKEN: (params) => {
    const name = nonBlankText(params.guestName);
    return name
      ? { key: 'Số điện thoại đã thuộc khách {0}.', values: [name] }
      : { key: 'Số điện thoại đã thuộc một khách khác.' };
  },
  GUEST_CHECKIN_GROUP_CLOSED: 'Nhóm khai báo đã đóng.',
  GUEST_IDENTITY_PURGED: 'Thông tin khách đã bị xóa.',
  GUEST_IDENTITY_ANONYMISED: 'Khách đã yêu cầu xóa thông tin nên không thể sửa.',
  NOT_FOUND: incompatibleServer,
  METHOD_NOT_ALLOWED: incompatibleServer,
  NOT_ACCEPTABLE: incompatibleServer,
  UNSUPPORTED_MEDIA_TYPE: incompatibleServer,
  PAYLOAD_TOO_LARGE: tooLarge,
  INTERNAL_ERROR: 'Máy chủ gặp sự cố. Vui lòng thử lại sau hoặc liên hệ quản trị viên.',
};
function codeMessage(
  code: string | undefined,
  params: ApiErrorParams = {},
  context: ErrorContext = {},
): Message | null {
  const entry = isApiErrorCode(code) ? codeMessages[code] : undefined;
  return typeof entry === 'string' ? { key: entry } : (entry?.(params, context) ?? null);
}

/**
 * The extension's one mapping from a failure to user-facing copy. Backend text is never shown;
 * specific backend codes are added here, with the HTTP status as the fallback.
 */
export function describeError(error: unknown, context: ErrorContext = {}): Message {
  const detail = errorDetail(error);
  if (detail) return detail;
  const failure = error instanceof ApiRequestError ? error.error : null;
  const status = failure?.kind === 'http' ? failure.status : null;
  const byCode = failure?.kind === 'http' ? codeMessage(failure.code, failure.params, context) : null;
  if (byCode) return byCode;
  const key =
    status === 401
      ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
      : status === 403
        ? 'Bạn chưa có quyền thực hiện thao tác này.'
        : status === 409
          ? 'Dữ liệu đã thay đổi hoặc thao tác không còn phù hợp. Vui lòng tải lại.'
          : status === 429
            ? 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.'
            : status === 404
              ? 'Không tìm thấy dữ liệu được yêu cầu.'
              : status === 400
                ? 'Vui lòng kiểm tra thông tin đã nhập.'
                : failure?.kind === 'validation'
                  ? 'Phản hồi máy chủ không tương thích với ứng dụng. Vui lòng liên hệ quản trị viên.'
                  : failure?.kind === 'network'
                    ? 'Chưa thể hoàn tất. Kiểm tra kết nối và thử lại.'
                    : 'Chưa thể hoàn tất thao tác. Vui lòng thử lại hoặc liên hệ quản trị viên.';
  return { key };
}

/** [describeError] where the error is shown: inside a hotel it reads that hotel's time zone. */
export function useDescribeError(): (error: unknown) => Message {
  const timeZone = useHotelTimeZone();
  return useCallback((error: unknown) => describeError(error, { timeZone }), [timeZone]);
}

/** The shown text of an error, re-rendered on a language switch. */
export function useErrorText(): (error: unknown) => string {
  useUiLanguage();
  const describe = useDescribeError();
  return useCallback((error: unknown) => translateMessage(describe(error)), [describe]);
}

import {
  ApiRequestError,
  isApiErrorCode,
  passwordLengthRange,
  positiveNumber,
  retryAfterSeconds,
  uploadLimitMegabytes,
  type ApiErrorCode,
  type ApiErrorParams,
} from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { VoiceMediaError, VoiceTeardownError, type VoiceMediaFailure } from '@repo/shared/platform';
import type { HotelClock } from '../hotel-clock';

/** Where the error is shown: [clock] is the active hotel's clock, absent outside a hotel. */
export interface ErrorContext {
  clock?: Pick<HotelClock, 'formatDateTime'> | null;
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
const unsupportedFile: Message = { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' };
const staleVerification: Message = { key: 'Dữ liệu đã thay đổi sau khi xác minh. Vui lòng xác minh lại.' };
const inactiveItem: Message = { key: 'Mục này hoặc mục liên quan đang ngừng hoạt động.' };
const supportState: Message = { key: 'Yêu cầu hỗ trợ không còn ở trạng thái phù hợp. Vui lòng làm mới.' };
const shiftDuration: Message = { key: 'Vui lòng chọn thời lượng ca làm hợp lệ.' };
const closedChannel: Message = { key: 'Kênh không còn nhận tin nhắn.' };
/** The fallback codes for a route, method or media type this build expects but the server does not offer. */
const incompatibleServer: Message = {
  key: 'Ứng dụng chưa tương thích với máy chủ. Vui lòng cập nhật ứng dụng hoặc liên hệ quản trị viên.',
};

/** Backend codes the app can receive, with copy of their own; unknown codes fall back to the HTTP status. */
const codeMessages: Readonly<
  Partial<Record<ApiErrorCode, Message | ((params: ApiErrorParams, context: ErrorContext) => Message | null)>>
> = {
  SUBSCRIPTION_REQUIRED: { key: 'Cơ sở chưa được gán gói StayFlow. Vui lòng liên hệ quản lý khách sạn.' },
  // The lock time is the hotel's wall clock; without the hotel's clock the copy leaves the time out.
  SUBSCRIPTION_EXPIRED: (params, { clock }) =>
    clock && typeof params.expiresAt === 'string' && !Number.isNaN(Date.parse(params.expiresAt))
      ? {
          key: 'Gói StayFlow của cơ sở đã hết hạn lúc {0}. Vui lòng liên hệ quản lý khách sạn.',
          values: [clock.formatDateTime(params.expiresAt)],
        }
      : { key: 'Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.' },
  SUBSCRIPTION_FEATURE_UNAVAILABLE: {
    key: 'Gói hiện tại chưa bao gồm tính năng này. Vui lòng liên hệ quản lý khách sạn.',
  },
  OTP_COOLDOWN: cooldown,
  ACTION_VERIFICATION_COOLDOWN: cooldown,
  PROPERTY_VERIFICATION_COOLDOWN: cooldown,
  CONFIGURATION_VERIFICATION_COOLDOWN: cooldown,
  STAFF_VERIFICATION_COOLDOWN: cooldown,
  INVALID_PASSWORD: passwordLength,
  STAFF_PASSWORD_LENGTH: passwordLength,
  TASK_READ_ONLY: { key: 'Công việc đã kết thúc nên không thể thay đổi.' },
  TASK_STALE_VERSION: { key: 'Công việc vừa được cập nhật. Vui lòng tải lại rồi thử lại.' },
  TASK_DEFERRED: { key: 'Công việc đang tạm hoãn. Hãy tiếp tục công việc trước khi thao tác.' },
  TASK_NOT_DEFERRABLE: { key: 'Chỉ có thể tạm hoãn công việc dọn phòng định kỳ chưa kết thúc.' },
  TASK_SELF_CLAIM_CLOSED: { key: 'Công việc này không còn nhận được nữa.' },
  TASK_ASSIGNMENT_NOT_OPEN: { key: 'Công việc này hiện không thể phân công.' },
  TASK_NOT_IN_PROGRESS: { key: 'Công việc không còn ở trạng thái đang thực hiện.' },
  TASK_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  TASK_MEDIA_TYPE_MISMATCH: unsupportedFile,
  TASK_MEDIA_CORRUPT: unsupportedFile,
  TASK_MEDIA_TOO_LARGE: tooLarge,
  RESERVATION_EXPIRED: { key: 'Lưu trú đã hết hạn.' },
  RESERVATION_CHECKOUT_BEFORE_CHECKIN: { key: 'Giờ trả phòng phải sau giờ nhận phòng.' },
  RESERVATION_EXPIRY_NOT_FUTURE: { key: 'Giờ trả phòng phải ở tương lai.' },
  RESERVATION_OVERLAP: { key: 'Phòng đã có lưu trú trong khoảng thời gian này.' },
  RESERVATION_ROOM_UNAVAILABLE: { key: 'Khách sạn hoặc phòng đang ngừng hoạt động.' },
  RESERVATION_CODE_INVALID: { key: 'Mã lưu trú không hợp lệ.' },
  RESERVATION_NATIVE_PMS_BOOKING_REQUIRED: {
    key: 'Khách sạn dùng StayFlow PMS: nhận phòng từ Đặt phòng để tạo lưu trú và QR.',
  },
  RESERVATION_BOOKING_OWNED: { key: 'Lưu trú này thuộc một đặt phòng. Hãy trả phòng từ đặt phòng.' },
  RESERVATION_CHECKOUT_REQUIRED: {
    key: 'Lưu trú này kết thúc bằng thủ tục trả phòng hoặc khi PMS của khách sạn báo phòng bẩn.',
  },
  PROPERTY_PMS_NATIVE_MONEY_OPEN: { key: 'Còn việc chưa xử lý xong trong StayFlow, không thể chuyển sang PMS ngoài.' },
  PROPERTY_ALREADY_ACTIVE: { key: 'Mục này đã đang hoạt động.' },
  PROPERTY_ALREADY_INACTIVE: { key: 'Mục này đã ngừng hoạt động.' },
  PROPERTY_RESOURCE_INACTIVE: inactiveItem,
  PROPERTY_REFERENCE_INACTIVE: inactiveItem,
  PROPERTY_ROOM_HAS_RESERVATION: { key: 'Phòng đang có lưu trú nên chưa thể thay đổi.' },
  PROPERTY_ROOM_IN_HOUSE: { key: 'Phòng đang có khách ở nên chưa thể chuyển sang Sẵn sàng.' },
  PROPERTY_ROOM_NOT_IN_HOUSE: { key: 'Phòng không có khách đang ở nên không thể chuyển sang Đang ở.' },
  PROPERTY_ROOM_TYPE_OVERBOOKED: {
    key: 'Loại phòng đã bán đủ số phòng cho các đặt phòng sắp tới, bỏ phòng này sẽ thiếu phòng.',
  },
  PROPERTY_RESOURCE_IN_USE: { key: 'Mục này đang được sử dụng nên chưa thể thay đổi.' },
  PROPERTY_ACCOMMODATION_STATE_UNCHANGED: { key: 'Khách sạn đã ở trạng thái này.' },
  PROPERTY_ACCOMMODATION_DELETED: { key: 'Khách sạn đã bị xóa.' },
  PROPERTY_STALE_VERIFICATION: staleVerification,
  PROPERTY_ROOM_CAPACITY_INVALID: { key: 'Sức chứa tiêu chuẩn và tối đa của loại phòng không hợp lệ.' },
  STAFF_EMAIL_EXISTS: { key: 'Email này đã được dùng cho nhân viên khác.' },
  STAFF_EMAIL_INVALID: { key: 'Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.' },
  WORK_SHIFT_REQUIRED: { key: 'Bạn đang ngoài ca. Bắt đầu ca làm việc trước khi thực hiện thao tác này.' },
  STAFF_SHIFT_RESUME_REQUIRED: { key: 'Vui lòng xác nhận tiếp tục ca làm hiện có.' },
  STAFF_NO_SHIFT_TO_RESUME: { key: 'Không có ca làm nào để tiếp tục. Vui lòng bắt đầu ca mới.' },
  STAFF_SHIFT_DURATION_REQUIRED: shiftDuration,
  STAFF_SHIFT_DURATION_INVALID: shiftDuration,
  STAFF_SHIFT_EXTENSION_INVALID: { key: 'Chỉ tăng ca thêm 30 phút, 1 giờ hoặc 2 giờ.' },
  STAFF_SHIFT_NOT_ACTIVE: { key: 'Ca làm đã kết thúc.' },
  STAFF_SHIFT_STALE: { key: 'Giờ kết thúc ca vừa thay đổi. Vui lòng xem lại.' },
  CONFIGURATION_SLA_INVALID: { key: 'Nhập số phút dương; thời gian nhắc phải trước thời gian chuyển lễ tân.' },
  CONFIGURATION_STALE_VERIFICATION: staleVerification,
  CONFIGURATION_INSPECTION_MANAGER_REQUIRED: {
    key: 'Cần một quản lý đang hoạt động có quyền xem, nhận, hoàn thành công việc và xem bằng chứng trước khi bật kiểm tra sau dọn.',
  },
  CONFIGURATION_UNAVAILABLE: { key: 'Chưa kiểm tra được người phụ trách kiểm tra phòng. Vui lòng thử lại.' },
  CONFIGURATION_KEY_EXISTS: { key: 'Khóa cấu hình đã tồn tại.' },
  SUPPORT_TICKET_NOT_OPEN: supportState,
  SUPPORT_TICKET_NOT_ACCEPTED: supportState,
  SUPPORT_TICKET_COMPLETED: supportState,
  SUPPORT_NO_AGENCY: { key: 'Khách sạn chưa có Agency hỗ trợ.' },
  SUPPORT_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  SUPPORT_MEDIA_TYPE_MISMATCH: unsupportedFile,
  SUPPORT_MEDIA_CORRUPT: unsupportedFile,
  SUPPORT_MEDIA_TOO_LARGE: tooLarge,
  SUPPORT_TOO_MANY_ATTACHMENTS: tooMany,
  COMMUNICATION_EDIT_NOT_SENDER: { key: 'Chỉ người gửi mới sửa được tin nhắn.' },
  COMMUNICATION_MESSAGE_EMPTY: { key: 'Tin nhắn cần có nội dung hoặc tệp đính kèm.' },
  COMMUNICATION_MESSAGE_TOO_LONG: (params) => {
    const max = positiveNumber(params.max);
    return max ? { key: 'Tin nhắn tối đa {0} ký tự.', values: [max] } : null;
  },
  COMMUNICATION_VOICE_CLOSED: { key: 'Phiên thoại đã kết thúc.' },
  COMMUNICATION_VOICE_UNAVAILABLE: { key: 'Bộ đàm tạm thời không dùng được. Vui lòng thử lại sau.' },
  COMMUNICATION_CHANNEL_READ_ONLY: closedChannel,
  COMMUNICATION_CHANNEL_ARCHIVED: closedChannel,
  COMMUNICATION_TASK_CHANNEL_LOCKED: { key: 'Kênh này do công việc quản lý nên không thể thay đổi.' },
  COMMUNICATION_CHANNEL_NOT_EDITABLE: { key: 'Chỉ cập nhật được kênh nội bộ đang hoạt động.' },
  COMMUNICATION_TOO_MANY_ATTACHMENTS: tooMany,
  COMMUNICATION_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  COMMUNICATION_MEDIA_TYPE_MISMATCH: unsupportedFile,
  COMMUNICATION_INVALID_MEDIA: unsupportedFile,
  COMMUNICATION_MEDIA_TOO_LARGE: tooLarge,
  INVENTORY_DOCUMENT_NOT_DRAFT: { key: 'Phiếu đã xử lý hoặc đã hủy. Vui lòng tải lại.' },
  INVENTORY_PMS_MODE_EXTERNAL: { key: 'Khách sạn đang dùng PMS bên ngoài nên không thể cập nhật tồn kho.' },
  INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE: {
    key: 'Khách đã trả phòng nên không thể giao đơn này. Vui lòng báo lễ tân hủy đơn.',
  },
  INVENTORY_ORDER_CASH_ANSWER_REQUIRED: { key: 'Vui lòng cho biết khách đã trả tiền mặt cho đơn này chưa.' },
  INVENTORY_STOCK_NEGATIVE: { key: 'Kho không còn đủ hàng cho đơn này. Vui lòng báo lễ tân.' },
  NOT_FOUND: incompatibleServer,
  METHOD_NOT_ALLOWED: incompatibleServer,
  NOT_ACCEPTABLE: incompatibleServer,
  UNSUPPORTED_MEDIA_TYPE: incompatibleServer,
  PAYLOAD_TOO_LARGE: tooLarge,
  INTERNAL_ERROR: { key: 'Máy chủ gặp sự cố. Vui lòng thử lại sau hoặc liên hệ quản trị viên.' },
};
const connectFailed: Message = {
  key: 'Chưa kết nối được âm thanh bộ đàm. Hãy thử lại hoặc đổi sang Wi-Fi/4G khác.',
};
/** What the user can do about each step of a voice join that stopped. */
const voiceStepMessages: Readonly<Record<VoiceMediaFailure, Message>> = {
  MICROPHONE_DENIED: {
    key: 'Chưa được phép dùng micro. Hãy bật quyền Micro trong cài đặt ứng dụng rồi vào lại bộ đàm.',
  },
  BACKGROUND_ACCESS_DENIED: { key: 'Hãy cho phép StayFlow chạy nền rồi vào lại bộ đàm.' },
  APP_INACTIVE: { key: 'Hãy mở ứng dụng StayFlow rồi vào lại bộ đàm.' },
  SERVICE_UNAVAILABLE: {
    key: 'Không bật được dịch vụ bộ đàm trên máy này. Vui lòng thử lại hoặc cập nhật ứng dụng.',
  },
  AUDIO_SESSION_FAILED: { key: 'Không khởi động được âm thanh. Hãy tắt ứng dụng khác đang dùng micro rồi thử lại.' },
  CONNECT_FAILED: connectFailed,
  CONNECT_TIMEOUT: connectFailed,
};
function codeMessage(
  code: string | undefined,
  params: ApiErrorParams = {},
  context: ErrorContext = {},
): Message | null {
  const entry = isApiErrorCode(code) ? codeMessages[code] : undefined;
  return typeof entry === 'function' ? entry(params, context) : (entry ?? null);
}

/** Features and platform adapters attach translatable copy to their errors as `detail`. */
function carriedMessage(error: unknown): Message | null {
  const detail: unknown = error instanceof Error && 'detail' in error ? error.detail : null;
  return detail && typeof detail === 'object' && 'key' in detail && typeof detail.key === 'string'
    ? (detail as Message)
    : null;
}

/**
 * The one place that turns a failure into user copy. Raw backend or platform messages are never
 * shown; `verification` covers OTP-confirmed actions where 401 means the code expired.
 */
export function describeError(
  error: unknown,
  kind: 'operation' | 'verification' = 'operation',
  context: ErrorContext = {},
): Message {
  const carried = carriedMessage(error);
  if (carried) return carried;
  if (error instanceof VoiceMediaError) return voiceStepMessages[error.failure];
  if (error instanceof VoiceTeardownError) return { key: 'Chưa tắt được bộ đàm trên máy. Hãy thử lại.' };
  if (error instanceof ApiRequestError) {
    const detail = error.error;
    if (detail.kind === 'validation')
      return { key: 'Phản hồi máy chủ không tương thích với ứng dụng. Vui lòng liên hệ quản trị viên.' };
    if (detail.kind === 'network') return { key: 'Chưa thể hoàn tất. Kiểm tra kết nối và thử lại.' };
    if (detail.kind === 'aborted') return { key: 'Thao tác đã bị hủy. Vui lòng thử lại.' };
    if (detail.kind === 'http') {
      const byCode = codeMessage(detail.code, detail.params, context);
      if (byCode) return byCode;
      if (detail.status === 401 && kind === 'verification')
        return {
          key: 'Mã xác minh hoặc phiên đăng nhập không còn hợp lệ. Vui lòng yêu cầu mã mới; đăng nhập lại nếu lỗi tiếp tục.',
        };
      if (detail.status === 401) return { key: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
      if (detail.status === 403) return { key: 'Bạn không có quyền thực hiện thao tác này.' };
      if (detail.status === 404) return { key: 'Dữ liệu không còn tồn tại hoặc bạn không thể truy cập.' };
      if (detail.status === 409)
        return { key: 'Dữ liệu đã thay đổi hoặc thao tác không còn khả dụng. Vui lòng làm mới.' };
      if (detail.status === 429)
        return detail.retryAfterSeconds
          ? { key: 'Vui lòng chờ {0} giây trước khi thử lại.', values: [detail.retryAfterSeconds] }
          : { key: 'Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.' };
      if (detail.status === 400) return { key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.' };
    }
  }
  return { key: 'Chưa thể hoàn tất thao tác. Vui lòng thử lại hoặc liên hệ quản trị viên.' };
}

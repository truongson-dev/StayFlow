import {
  ApiRequestError,
  isApiErrorCode,
  positiveNumber,
  retryAfterSeconds,
  uploadLimitMegabytes,
  type ApiErrorCode,
  type ApiErrorParams,
} from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';

/** A file over a context's attachment limit or the server's upload limit, with the limit when the backend sends it. */
const tooLarge = (params: ApiErrorParams): Message => {
  const limit = uploadLimitMegabytes(params);
  return limit === null
    ? { key: 'Tệp quá lớn.' }
    : { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [limit] };
};

const unsupportedFile: Message = { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' };
const closedConversation: Message = { key: 'Hội thoại này không còn nhận tin nhắn.' };
const invalidDeclaration: Message = { key: 'Thông tin khai báo chưa hợp lệ. Vui lòng kiểm tra lại.' };
const unavailable: Message = { key: 'Hệ thống tạm thời gián đoạn. Vui lòng thử lại sau.' };
const serviceNotOffered: Message = { key: 'Dịch vụ này chưa có ở khách sạn. Vui lòng liên hệ lễ tân.' };
/** The fallback codes for a route, method or media type this page expects but the server does not offer. */
const incompatibleServer: Message = {
  key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ lễ tân.',
};

/** `GUEST_INVALID_INPUT` names the refused field, e.g. `checkInDate`, `representative.address`, `people[2].email`. */
function invalidGuestInput(params: ApiErrorParams): Message {
  const field = typeof params.field === 'string' ? params.field : '';
  // Past arrival or beyond the accommodation's pre-declaration window (unusedDeclarationDays, sent as maxDays).
  if (field === 'checkInDate') {
    const days = positiveNumber(params.maxDays);
    return days
      ? { key: 'Ngày nhận phòng phải từ hôm nay và trong vòng {0} ngày tới.', values: [days] }
      : { key: 'Ngày nhận phòng phải từ hôm nay và nằm trong thời gian khách sạn cho phép khai báo trước.' };
  }
  if (field === 'checkOutDate') return { key: 'Ngày trả phòng phải sau ngày nhận phòng.' };
  if (field === 'people') return { key: 'Mỗi đoàn khai báo tối đa {0} thành viên.', values: [50] };
  if (field === 'targetCode') return { key: 'Mã đoàn gồm 6 ký tự chữ và số.' };
  if (field.startsWith('representative.'))
    return { key: 'Thông tin người đại diện chưa hợp lệ. Vui lòng kiểm tra lại.' };
  const member = /^people\[(\d+)\]\./.exec(field);
  if (member)
    return { key: 'Thông tin thành viên {0} chưa hợp lệ. Vui lòng kiểm tra lại.', values: [Number(member[1]) + 1] };
  return invalidDeclaration;
}

/**
 * `BOOKING_INVALID_STATE` of a checkout request: only a group room still to arrive (`reason` `ROOM_PENDING`, with the
 * `pendingRooms` count) has copy of its own; any other state keeps the checkout card's closed copy.
 */
function invalidBookingState(params: ApiErrorParams): Message | null {
  if (params.reason !== 'ROOM_PENDING') return null;
  const rooms = positiveNumber(params.pendingRooms);
  return rooms
    ? {
        key: 'Đặt phòng của bạn còn {0} phòng chưa nhận. Vui lòng liên hệ lễ tân để xử lý trước khi trả phòng.',
        values: [rooms],
      }
    : { key: 'Đặt phòng của bạn còn phòng chưa nhận. Vui lòng liên hệ lễ tân để xử lý trước khi trả phòng.' };
}

/** Backend codes a guest can receive, with copy of their own. */
const codeMessages: Readonly<Partial<Record<ApiErrorCode, Message | ((params: ApiErrorParams) => Message | null)>>> = {
  SUBSCRIPTION_REQUIRED: { key: 'Dịch vụ hiện chưa sẵn sàng. Vui lòng liên hệ lễ tân.' },
  SUBSCRIPTION_EXPIRED: { key: 'Dịch vụ hiện chưa sẵn sàng. Vui lòng liên hệ lễ tân.' },
  SUBSCRIPTION_FEATURE_UNAVAILABLE: { key: 'Khách sạn chưa bật tính năng này. Vui lòng liên hệ lễ tân.' },
  ANALYTIC_GUEST_REQUIRED: { key: 'Chỉ khách đang lưu trú tại khách sạn này mới gửi được yêu cầu.' },
  ANALYTIC_STAY_INACTIVE: { key: 'Lưu trú của bạn không còn hiệu lực. Vui lòng liên hệ lễ tân.' },
  ANALYTIC_PROCESS_INACTIVE: { key: 'Khách sạn tạm thời chưa nhận yêu cầu. Vui lòng thử lại sau hoặc liên hệ lễ tân.' },
  BOOKING_INVALID_STATE: invalidBookingState,
  RESERVATION_EXPIRED: { key: 'Lưu trú của bạn đã hết hạn. Vui lòng liên hệ lễ tân nếu cần hỗ trợ.' },
  COMMUNICATION_MESSAGE_EMPTY: { key: 'Tin nhắn cần có nội dung hoặc tệp đính kèm.' },
  COMMUNICATION_MESSAGE_TOO_LONG: (params) => {
    const max = positiveNumber(params.max);
    return max ? { key: 'Tin nhắn tối đa {0} ký tự.', values: [max] } : null;
  },
  COMMUNICATION_CHANNEL_READ_ONLY: closedConversation,
  COMMUNICATION_CHANNEL_ARCHIVED: closedConversation,
  COMMUNICATION_TOO_MANY_ATTACHMENTS: (params) => {
    const max = positiveNumber(params.max);
    return max ? { key: 'Chỉ được đính kèm tối đa {0} tệp.', values: [max] } : null;
  },
  COMMUNICATION_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  COMMUNICATION_MEDIA_TYPE_MISMATCH: unsupportedFile,
  COMMUNICATION_INVALID_MEDIA: unsupportedFile,
  COMMUNICATION_MEDIA_TOO_LARGE: tooLarge,
  GUEST_INVALID_INPUT: invalidGuestInput,
  // Used for a check-in and expired look the same (both revoke the token): the copy fits either.
  GUEST_UNAUTHENTICATED: {
    key: 'Bản khai báo này đã được dùng để nhận phòng hoặc đã hết hạn. Nếu cần hỗ trợ, vui lòng liên hệ lễ tân.',
  },
  GUEST_NOT_FOUND: { key: 'Không tìm thấy thông tin. Vui lòng kiểm tra lại mã hoặc liên kết khai báo.' },
  GUEST_RATE_LIMITED: (params) => {
    const seconds = retryAfterSeconds(params);
    return seconds !== null
      ? { key: 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau {0} giây.', values: [seconds] }
      : { key: 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau.' };
  },
  GUEST_CHECKIN_GROUP_CLOSED: { key: 'Bản khai báo đã đóng: đã nhận phòng hoặc đã hết hạn.' },
  GUEST_DUPLICATE_IDENTITY: { key: 'Hai người có cùng số giấy tờ nhưng thông tin khác nhau. Vui lòng kiểm tra lại.' },
  GUEST_UNAVAILABLE: unavailable,
  INVENTORY_ORDER_PRICE_CHANGED: {
    key: 'Giá đã thay đổi. Vui lòng xem tổng tiền mới trước khi đặt hàng.',
  },
  // Guests never see stock counts or item codes; the refreshed menu shows what can still be ordered.
  INVENTORY_ORDER_STOCK_SHORT: { key: 'Một món trong giỏ không còn đủ hàng. Vui lòng giảm số lượng rồi đặt lại.' },
  // The hotel runs bookings or stock in an external PMS, so StayFlow cannot take this guest order or request.
  INVENTORY_PMS_MODE_EXTERNAL: serviceNotOffered,
  BOOKING_PMS_MODE_EXTERNAL: serviceNotOffered,
  INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE: { key: 'Bạn chỉ đặt được hàng khi đã nhận phòng. Vui lòng liên hệ lễ tân.' },
  // A staff member already took the request or delivery; only reception can stop it now.
  TASK_CANCEL_OWNED: { key: 'Nhân viên đã nhận việc này nên không hủy được nữa. Vui lòng liên hệ lễ tân.' },
  INVENTORY_IDEMPOTENCY_CONFLICT: {
    key: 'Đơn này đã được gửi với nội dung khác. Vui lòng kiểm tra mục Dịch vụ trước khi đặt lại.',
  },
  NOT_FOUND: incompatibleServer,
  METHOD_NOT_ALLOWED: incompatibleServer,
  NOT_ACCEPTABLE: incompatibleServer,
  UNSUPPORTED_MEDIA_TYPE: incompatibleServer,
  PAYLOAD_TOO_LARGE: tooLarge,
  INTERNAL_ERROR: unavailable,
};

/**
 * The guest app's one mapping from a backend code to its own copy. Null means no specific copy:
 * each screen then shows its own recovery text. Backend text is never shown.
 */
export function describeRequestError(error: unknown): Message | null {
  const failure = error instanceof ApiRequestError && error.error.kind === 'http' ? error.error : null;
  const entry = isApiErrorCode(failure?.code) ? codeMessages[failure.code] : undefined;
  return typeof entry === 'function' ? entry(failure?.params ?? {}) : (entry ?? null);
}

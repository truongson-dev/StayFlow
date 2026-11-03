import {
  ApiRequestError,
  clockTime,
  isApiErrorCode,
  passwordLengthRange,
  positiveNumber,
  retryAfterSeconds,
  uploadLimitMegabytes,
  type ApiErrorCode,
  type ApiErrorParams,
} from '@repo/shared/api';
import { intlLocale, type Message } from '@repo/shared/i18n';
import { formatMoney } from '@repo/shared/lib';
import { getLocale } from '../platform';
import { formatDateTime } from './date-time';

/** A file over a context's attachment limit or the server's upload limit, with the limit when the backend sends it. */
const tooLarge = (params: ApiErrorParams): Message => {
  const limit = uploadLimitMegabytes(params);
  return limit === null
    ? { key: 'Tệp quá lớn.' }
    : { key: 'Tệp quá lớn. Dung lượng tối đa là {0} MB.', values: [limit] };
};

const cooldown = (params: ApiErrorParams): Message | null => {
  const seconds = retryAfterSeconds(params);
  return seconds === null ? null : { key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.', values: [seconds] };
};
const passwordLength = (params: ApiErrorParams): Message | null => {
  const range = passwordLengthRange(params);
  return range ? { key: 'Mật khẩu phải có từ {0} đến {1} ký tự.', values: [range.min, range.max] } : null;
};
const unsupportedFile: Message = { key: 'Tệp không đúng định dạng được hỗ trợ hoặc đã bị hỏng.' };
const inactiveItem: Message = { key: 'Mục này hoặc mục liên quan đang ngừng hoạt động.' };
const sameAgency: Message = { key: 'Không thể chuyển khách hàng cho chính đối tác này.' };
const supportState: Message = { key: 'Yêu cầu hỗ trợ không còn ở trạng thái phù hợp. Vui lòng làm mới.' };
const trialState: Message = { key: 'Đăng ký dùng thử không còn ở trạng thái phù hợp. Vui lòng làm mới.' };
const externalPms: Message = { key: 'Khách sạn đang dùng PMS bên ngoài nên không thể ghi dữ liệu này.' };
const staleVersion: Message = { key: 'Dữ liệu vừa được người khác cập nhật. Vui lòng làm mới và thử lại.' };
const replayedRequest: Message = { key: 'Yêu cầu này đã được gửi với nội dung khác. Vui lòng mở lại biểu mẫu.' };
const cashShiftRequired: Message = { key: 'Cần mở ca thu ngân tại quầy lễ tân trước khi thu chi tiền mặt.' };
const staleVerification: Message = { key: 'Dữ liệu đã thay đổi sau khi xác minh. Vui lòng xác minh lại.' };
/** The fallback codes for a route, method or media type this build expects but the server does not offer. */
const incompatibleServer: Message = {
  key: 'Trang chưa tương thích với máy chủ. Vui lòng tải lại trang hoặc liên hệ quản trị viên.',
};
/** `reason` tells why the booking refused the step: an expired hold, an ended stay or a check-in before arrival. */
const bookingState = (params: ApiErrorParams): Message =>
  params.reason === 'HOLD_EXPIRED'
    ? { key: 'Đặt phòng giữ chỗ đã hết hạn.' }
    : params.reason === 'STAY_ENDED'
      ? { key: 'Lưu trú đã kết thúc.' }
      : params.reason === 'REINSTATE_CLOSED'
        ? { key: 'Đã qua ngày làm việc của lần không đến nên không thể khôi phục đặt phòng.' }
        : params.reason === 'BEFORE_ARRIVAL'
          ? { key: 'Chưa đến ngày nhận phòng của đặt phòng này.' }
          : { key: 'Đặt phòng không còn ở trạng thái phù hợp. Vui lòng làm mới.' };
const misaCatalog: Message = {
  key: 'Ký hiệu và mẫu số của hóa đơn không có trong danh sách MISA cấp cho khách sạn. Hãy bấm Kiểm tra kết nối trong tab Kết nối MISA, chọn Dùng ký hiệu này ở mẫu đúng rồi tạo hóa đơn mới.',
};
const misaSerialMissing: Message = {
  key: 'Hóa đơn chưa có ký hiệu hoặc mẫu số. Hãy nhập trong Cấu hình khách sạn rồi tạo hóa đơn mới.',
};
/** MISA steps with copy of their own; an invoice keeps the serial and template it was drafted with. */
const misaSteps: Readonly<Record<string, Message>> = {
  MISA_TEMPLATE_NOT_AVAILABLE: misaCatalog,
  MISA_WEBAPP_TEMPLATE_NOT_FOUND: misaCatalog,
  MISA_SERIES_REQUIRED: misaSerialMissing,
  MISA_TEMPLATE_REQUIRED: misaSerialMissing,
  MISA_CONNECTION_FAILED: { key: 'Không kết nối được tới MISA. Vui lòng thử lại sau ít phút.' },
};
/** `providerCode` names the MISA step that refused; a step without copy of its own keeps [general]. */
const misaStep =
  (general: Message) =>
  (params: ApiErrorParams): Message => {
    const step = params.providerCode;
    return (typeof step === 'string' && Object.hasOwn(misaSteps, step) && misaSteps[step]) || general;
  };

/** Backend codes Console can receive, with copy of their own; unlisted codes fall back to the HTTP status. */
/** How much a reduction may still take off, when the backend names it. */
const adjustmentLimit = (params: ApiErrorParams): Message => {
  if (typeof params.maxReduction !== 'number') return { key: 'Không thể điều chỉnh chi phí này.' };
  return params.maxReduction > 0
    ? {
        key: 'Chỉ được giảm thêm tối đa {0}, bằng phần tiền phòng còn lại.',
        values: [formatMoney(params.maxReduction, intlLocale(getLocale()))],
      }
    : { key: 'Không còn tiền phòng để giảm trong chi phí này.' };
};
const codeMessages: Readonly<Partial<Record<ApiErrorCode, Message | ((params: ApiErrorParams) => Message | null)>>> = {
  SUBSCRIPTION_FEATURE_UNAVAILABLE: {
    key: 'Gói hiện tại chưa bao gồm tính năng này. Liên hệ Agency hoặc StayFlow để được hỗ trợ.',
  },
  SUBSCRIPTION_REQUIRED: { key: 'Cơ sở chưa có gói sử dụng. Vào Chọn gói để gửi yêu cầu qua Agency.' },
  // Rendered copy, so the instant follows the active language like the plan page's own expiry.
  SUBSCRIPTION_EXPIRED: (params) =>
    typeof params.expiresAt === 'string' && !Number.isNaN(Date.parse(params.expiresAt))
      ? {
          key: 'Gói StayFlow của cơ sở đã hết hạn lúc {0}. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.',
          values: [formatDateTime(params.expiresAt, intlLocale(getLocale()))],
        }
      : { key: 'Gói StayFlow của cơ sở đã hết hạn. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.' },
  SUBSCRIPTION_CONFLICT: { key: 'Cấu hình gói vừa thay đổi. Tải lại cấu hình và thử lại.' },
  SUBSCRIPTION_CAPACITY_EXCEEDED: (params) => {
    if (typeof params.used !== 'number' || typeof params.limit !== 'number')
      return { key: 'Tổng số cơ sở, phòng hoặc nhân viên trong gói đã vượt hạn mức.' };
    const key =
      params.resource === 'rooms'
        ? 'Cơ sở đang có {0} phòng, gói này tối đa {1}.'
        : params.resource === 'properties'
          ? 'Đang sử dụng {0} cơ sở, gói này tối đa {1}.'
          : params.resource === 'staff'
            ? 'Đang sử dụng {0} nhân viên, gói này tối đa {1}.'
            : null;
    return key
      ? { key, values: [params.used, params.limit] }
      : { key: 'Tổng số cơ sở, phòng hoặc nhân viên trong gói đã vượt hạn mức.' };
  },
  SUBSCRIPTION_CONTRACT_REQUIRED: { key: 'Hạn mức Enterprise được xác định theo hợp đồng.' },
  PAYMENT_QR_CHANGED: { key: 'QR đã được người khác thay đổi. Đóng cửa sổ và tải lại trước khi sửa.' },
  SUBSCRIPTION_QUOTE_CHANGED: { key: 'Giá hoặc cấu hình đã đổi. Xem lại tổng giá trước khi áp dụng.' },
  SUBSCRIPTION_CHANGED: { key: 'Gói đã được cập nhật ở nơi khác. Tải lại để tiếp tục.' },
  SUBSCRIPTION_COVERAGE_REQUIRED: { key: 'Cần giữ các cơ sở hiện có trong phạm vi gói.' },
  SUBSCRIPTION_COVERAGE_INCOMPLETE: (params) =>
    typeof params.limit === 'number'
      ? { key: 'Gói này dùng được cho {0} cơ sở. Hãy chọn đủ {0} cơ sở.', values: [params.limit] }
      : { key: 'Hãy chọn đủ số cơ sở mà gói này dùng được.' },
  SUBSCRIPTION_PLAN_CHANGED: { key: 'Danh mục đã thay đổi. Tải lại trước khi chỉnh sửa.' },
  SUBSCRIPTION_INVALID_INPUT: { key: 'Kiểm tra cấu hình, kỳ sử dụng, giá và cơ sở đã chọn.' },
  SUBSCRIPTION_FORBIDDEN: { key: 'Bạn chưa có quyền thực hiện thao tác này.' },
  SUBSCRIPTION_NOT_FOUND: { key: 'Không tìm thấy thông tin hoặc bạn không còn quyền truy cập.' },
  SUBSCRIPTION_AGENCY_REQUIRED: { key: 'Cơ sở chưa có Agency quản lý. Liên hệ StayFlow để được hỗ trợ.' },
  SUBSCRIPTION_AGENCY_MISMATCH: {
    key: 'Các cơ sở đã chọn thuộc những Agency khác nhau. Gửi yêu cầu riêng cho từng Agency.',
  },
  SUBSCRIPTION_REQUEST_OPEN: { key: 'Cơ sở đã có một yêu cầu gói đang chờ xử lý.' },
  SUBSCRIPTION_REQUEST_STATE: { key: 'Yêu cầu đã chuyển sang bước khác. Tải lại để xem trạng thái mới.' },
  SUBSCRIPTION_REQUEST_CHANGED: { key: 'Yêu cầu đã được cập nhật ở nơi khác. Tải lại để tiếp tục.' },

  PASSWORD_RESET_LINK_INVALID: {
    key: 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu liên kết mới.',
  },
  AUTHENTICATION_ACCOUNT_NOT_FOUND: { key: 'Không tìm thấy tài khoản chủ khách sạn đang hoạt động.' },
  OTP_COOLDOWN: cooldown,
  ACTION_VERIFICATION_COOLDOWN: cooldown,
  ACTION_VERIFICATION_FAILED: { key: 'Mã xác minh không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.' },
  COMMUNICATION_MESSAGE_CHANGED: { key: 'Tin nhắn vừa được sửa. Đóng và mở lại để xem nội dung mới nhất.' },
  COMMUNICATION_MENTION_UNAVAILABLE: {
    key: 'Thành viên được nhắc không còn quyền vào hội thoại. Hãy bỏ tên đó và gửi lại.',
  },
  COMMUNICATION_CLIENT_MESSAGE_ID_REUSED: replayedRequest,
  COMMUNICATION_EDIT_NOT_SENDER: { key: 'Bạn chỉ có thể sửa tin nhắn của mình.' },
  COMMUNICATION_MESSAGE_TOO_LONG: { key: 'Tin nhắn không được quá 10.000 ký tự.' },
  COMMUNICATION_MESSAGE_EMPTY: { key: 'Nhập tin nhắn hoặc chọn ảnh/video để gửi.' },
  COMMUNICATION_MEDIA_TOO_LARGE: tooLarge,
  COMMUNICATION_MEDIA_TYPE_MISMATCH: unsupportedFile,
  COMMUNICATION_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  COMMUNICATION_INVALID_MEDIA: unsupportedFile,
  ACTION_VERIFICATION_REQUIRED: { key: 'Thao tác này cần xác minh bằng mã gửi tới email của bạn.' },
  PROPERTY_VERIFICATION_COOLDOWN: cooldown,
  CONFIGURATION_VERIFICATION_COOLDOWN: cooldown,
  STAFF_VERIFICATION_COOLDOWN: cooldown,
  INVALID_PASSWORD: passwordLength,
  STAFF_PASSWORD_LENGTH: passwordLength,
  PROPERTY_ALREADY_ACTIVE: { key: 'Mục này đã đang hoạt động.' },
  PROPERTY_ALREADY_INACTIVE: { key: 'Mục này đã ngừng hoạt động.' },
  PROPERTY_RESOURCE_INACTIVE: inactiveItem,
  PROPERTY_REFERENCE_INACTIVE: inactiveItem,
  PROPERTY_ROOM_STALE: { key: 'Phòng đã thay đổi. Kiểm tra trạng thái mới rồi thử lại.' },
  PROPERTY_ROOM_STATUS_ACTION_REQUIRED: { key: 'Dùng thao tác Đổi trạng thái vận hành để thay đổi tình trạng phòng.' },
  PROPERTY_PMS_STATUS_MANAGED: { key: 'Đổi trạng thái phòng trên PMS đang kết nối.' },
  PROPERTY_ROOM_OCCUPANCY_MANAGED: { key: 'Phòng có khách phải xử lý qua nhận hoặc trả phòng.' },
  PROPERTY_ROOM_HAS_RESERVATION: { key: 'Phòng đang có lưu trú nên chưa thể thay đổi.' },
  PROPERTY_ROOM_IN_HOUSE: { key: 'Phòng đang có khách ở nên chưa thể chuyển sang Sẵn sàng.' },
  PROPERTY_ROOM_NOT_IN_HOUSE: { key: 'Phòng không có khách đang ở nên không thể chuyển sang Đang ở.' },
  PROPERTY_ROOM_TYPE_OVERBOOKED: {
    key: 'Hạng phòng đã bán đủ số phòng cho các đặt phòng sắp tới, bỏ phòng này sẽ thiếu phòng.',
  },
  PROPERTY_RESOURCE_IN_USE: { key: 'Mục này đang được sử dụng nên chưa thể thay đổi.' },
  PROPERTY_ACCOMMODATION_STATE_UNCHANGED: { key: 'Khách sạn đã ở trạng thái này.' },
  PROPERTY_ACCOMMODATION_DELETED: { key: 'Khách sạn đã bị xóa.' },
  PROPERTY_STALE_VERIFICATION: staleVerification,
  PROPERTY_SAME_AGENCY: sameAgency,
  PROPERTY_OWNER_AGENCY_MISMATCH: {
    key: 'Các khách sạn chưa xóa của cùng một chủ phải thuộc cùng một tổ chức Agency. Vui lòng kiểm tra tổ chức đang quản lý.',
  },
  PROPERTY_CLIENT_OWNERSHIP_CHANGED: {
    key: 'Khách hàng vừa được chuyển sang đối tác khác. Vui lòng làm mới và thử lại.',
  },
  PROPERTY_CUSTOMER_EMAIL_EXISTS: { key: 'Email chủ khách sạn đã được sử dụng.' },
  PROPERTY_CUSTOMER_EMAIL_INVALID: { key: 'Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.' },
  // T11b: params count what StayFlow still holds: in-house stays, bookings awaiting arrival, deposits, other folio
  // balances, an open cash shift and unsettled debts.
  PROPERTY_PMS_NATIVE_MONEY_OPEN: { key: 'Còn việc chưa xử lý xong trong StayFlow, không thể chuyển sang PMS ngoài.' },
  PROPERTY_ROOM_CAPACITY_INVALID: { key: 'Sức chứa tiêu chuẩn và tối đa của hạng phòng không hợp lệ.' },
  STAFF_EMAIL_EXISTS: { key: 'Email này đã được dùng cho nhân viên khác.' },
  STAFF_EMAIL_INVALID: { key: 'Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.' },
  AGENCY_ACCOUNT_INACTIVE: { key: 'Thành viên này đang ngừng hoạt động. Hãy chọn người khác.' },
  AGENCY_ASSIGNMENT_CHANGED: { key: 'Phân công đã thay đổi. Mở lại để xem người phụ trách mới nhất.' },
  AGENCY_CLIENT_UNAVAILABLE: { key: 'Khách hàng không còn ở trạng thái cho phép phân công.' },
  AGENCY_MEMBERSHIP_ENDED: { key: 'Thành viên đã rời Agency. Vui lòng làm mới.' },
  AGENCY_LAST_ADMINISTRATOR: { key: 'Cần giữ ít nhất một quản trị viên đang hoạt động.' },
  AGENCY_ACCOUNT_CHANGED: { key: 'Tài khoản đã thay đổi. Mở lại thành viên để xem thông tin mới nhất.' },
  AGENCY_MEMBERSHIP_CHANGED: { key: 'Vai trò đã thay đổi. Mở lại thành viên để xem thông tin mới nhất.' },
  AGENCY_HANDOVER_REQUIRED: { key: 'Hãy bàn giao các khách hàng đang phụ trách trước khi khóa hoặc xóa thành viên.' },
  AGENCY_ORGANIZATION_CHANGED: { key: 'Agency đã thay đổi. Vui lòng làm mới trước khi tiếp tục.' },
  AGENCY_ORGANIZATION_INACTIVE: { key: 'Agency đang ngừng hoạt động.' },
  AGENCY_ROLE_UNAVAILABLE: { key: 'Quyền của vai trò đã thay đổi. Chọn vai trò bạn được phép cấp.' },
  AGENCY_EMAIL_EXISTS: { key: 'Email này đã được dùng cho một tài khoản Agency.' },
  AGENCY_EMAIL_INVALID: { key: 'Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.' },
  AGENCY_SAME_RECEIVER: sameAgency,
  AGENCY_RECEIVER_INACTIVE: { key: 'Đối tác tiếp nhận đang ngừng hoạt động.' },
  AGENCY_TRANSFER_REQUIRED: { key: 'Vui lòng chọn một đối tác đang hoạt động để tiếp nhận khách hàng trước.' },
  SUPPORT_TICKET_NOT_OPEN: supportState,
  SUPPORT_TICKET_NOT_ACCEPTED: supportState,
  SUPPORT_TICKET_COMPLETED: supportState,
  SUPPORT_TICKET_SAME_PARTY: { key: 'Yêu cầu hỗ trợ đã do bên này xử lý.' },
  SUPPORT_NO_AGENCY: { key: 'Khách sạn chưa có đối tác hỗ trợ.' },
  SUPPORT_TRIAL_ALREADY_CLAIMED: (params) =>
    typeof params.holder === 'string' && params.holder.trim()
      ? { key: '{0} đã nhận đăng ký dùng thử này.', values: [params.holder] }
      : { key: 'Đăng ký dùng thử này đã có đối tác khác nhận.' },
  SUPPORT_TRIAL_NOT_CLAIMED: trialState,
  SUPPORT_TRIAL_CLOSED: trialState,
  SUPPORT_MEDIA_UNSUPPORTED_TYPE: unsupportedFile,
  SUPPORT_MEDIA_TYPE_MISMATCH: unsupportedFile,
  SUPPORT_MEDIA_CORRUPT: unsupportedFile,
  SUPPORT_MEDIA_TOO_LARGE: tooLarge,
  SUPPORT_TOO_MANY_ATTACHMENTS: (params) => {
    const max = positiveNumber(params.max);
    return max ? { key: 'Chỉ được đính kèm tối đa {0} tệp.', values: [max] } : null;
  },
  BOOKING_IDEMPOTENCY_CONFLICT: replayedRequest,
  PRICING_VOUCHER_NOT_FOUND: { key: 'Không tìm thấy mã voucher.' },
  PRICING_VOUCHER_INACTIVE: { key: 'Voucher đang ngừng áp dụng.' },
  PRICING_VOUCHER_NOT_STARTED: { key: 'Voucher chưa đến thời gian áp dụng.' },
  PRICING_VOUCHER_EXPIRED: { key: 'Voucher đã hết hạn.' },
  PRICING_VOUCHER_QUOTA_EXCEEDED: { key: 'Voucher đã hết lượt sử dụng.' },
  PRICING_VOUCHER_MIN_SPEND: (params) =>
    positiveNumber(params.minSpend)
      ? { key: 'Tiền phòng chưa đạt giá trị tối thiểu {0} VND.', values: [params.minSpend as number] }
      : { key: 'Tiền phòng chưa đạt giá trị tối thiểu của voucher.' },
  PRICING_VOUCHER_CODE_TAKEN: { key: 'Mã voucher này đã được sử dụng.' },
  PRICING_STALE_VERSION: { key: 'Voucher vừa được người khác cập nhật. Vui lòng làm mới và thử lại.' },
  PRICING_OVERNIGHT_OUT_OF_WINDOW: (params) => {
    const start = clockTime(params.startTime);
    const end = clockTime(params.endTime);
    return start && end
      ? {
          key: 'Giá qua đêm chỉ áp dụng một đêm, nhận từ {0} và trả trước {1} hôm sau. Hãy chọn giá theo ngày.',
          values: [start, end],
        }
      : { key: 'Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.' };
  },
  DATA_IMPORT_PMS_MODE_EXTERNAL: {
    key: 'Khách sạn đang dùng PMS bên ngoài nên không nhập dữ liệu bằng Excel được.',
  },
  DATA_IMPORT_FILE_REQUIRED: { key: 'Hãy chọn một file Excel (.xlsx) để tải lên.' },
  DATA_IMPORT_FILE_TOO_LARGE: tooLarge,
  DATA_IMPORT_FILE_UNREADABLE: {
    key: 'Không đọc được file này. Hãy chọn file Excel (.xlsx) chưa bị hỏng hoặc đặt mật khẩu.',
  },
  DATA_IMPORT_TOO_MANY_SHEETS: (params) =>
    positiveNumber(params.limit)
      ? { key: 'File có quá nhiều sheet. Mỗi lần nhập tối đa {0} sheet.', values: [params.limit as number] }
      : { key: 'File có quá nhiều sheet.' },
  DATA_IMPORT_TOO_MANY_ROWS: (params) =>
    positiveNumber(params.limit)
      ? { key: 'File có quá nhiều dòng. Mỗi lần nhập tối đa {0} dòng.', values: [params.limit as number] }
      : { key: 'File có quá nhiều dòng.' },
  DATA_IMPORT_NO_DATA: { key: 'File chưa có dòng dữ liệu nào để nhập.' },
  DATA_IMPORT_TEMPLATE_COLUMN_MISSING: (params) =>
    typeof params.sheet === 'string' && typeof params.column === 'string'
      ? { key: 'Sheet {0} thiếu cột {1}. Hãy dùng đúng file mẫu.', values: [params.sheet, params.column] }
      : { key: 'File thiếu một cột bắt buộc. Hãy dùng đúng file mẫu.' },
  DATA_IMPORT_ROWS_INVALID: {
    key: 'Danh sách dòng cần nhập không còn hợp lệ. Hãy tải file lên lại để xem trước.',
  },
  DATA_IMPORT_SHEET_NOT_ALLOWED: {
    key: 'Tài khoản hoặc gói hiện tại chưa cho nhập một phần dữ liệu trong file này. Hãy tải file lên lại để xem trước.',
  },
  DATA_IMPORT_UNDERSTANDING_UNAVAILABLE: {
    key: 'Hiện chưa đọc được file từ hệ thống khác. Bạn hãy thử lại sau hoặc chọn cách "Tự nhập vào file mẫu".',
  },
  DATA_IMPORT_TIMED_OUT: { key: 'Việc nhập mất quá nhiều thời gian nên chưa có gì được lưu. Vui lòng thử lại.' },
  DATA_IMPORT_CONFLICT: { key: 'Dữ liệu vừa được người khác thay đổi nên chưa có gì được lưu. Vui lòng thử lại.' },
  DATA_IMPORT_UNAVAILABLE: { key: 'Chưa nhập được lúc này. Vui lòng thử lại sau.' },
  DATA_IMPORT_INVALID_INPUT: { key: 'Yêu cầu nhập dữ liệu chưa hợp lệ. Vui lòng thử lại.' },
  REPORTING_INVALID_INPUT: {
    key: 'Khoảng ngày không hợp lệ: tối đa 366 ngày và ngày bắt đầu không sau ngày kết thúc.',
  },
  REPORTING_ANALYTICS_RANGE_ORDER: { key: 'Thời điểm bắt đầu phải trước thời điểm kết thúc.' },
  REPORTING_ANALYTICS_RANGE_FUTURE: { key: 'Chưa xem được ngày chưa tới. Hãy chọn đến hết hôm nay.' },
  REPORTING_ANALYTICS_RANGE_TOO_LONG: { key: 'Chọn tối đa 1 năm mỗi lần xem.' },
  REPORTING_PMS_MODE_EXTERNAL: {
    key: 'Khách sạn đang dùng PMS bên ngoài nên StayFlow không có sổ thu chi để phân tích dòng tiền.',
  },
  FINANCE_PMS_MODE_EXTERNAL: externalPms,
  FINANCE_STALE_VERSION: staleVersion,
  FINANCE_IDEMPOTENCY_CONFLICT: replayedRequest,
  FINANCE_SETTLE_EXCEEDS_BALANCE: { key: 'Số tiền thanh toán vượt quá số còn nợ.' },
  FINANCE_ENTRY_OWNED: { key: 'Phiếu này do nghiệp vụ khác tạo; hãy hủy ở nghiệp vụ gốc.' },
  FINANCE_GROUP_OWNED: { key: 'Nhóm này do nghiệp vụ khác ghi nhận nên không lập phiếu tay được.' },
  FINANCE_GROUP_DIRECTION_MISMATCH: { key: 'Nhóm không khớp với loại phiếu thu hoặc chi.' },
  FINANCE_ENTRY_ALREADY_VOID: { key: 'Phiếu đã được hủy trước đó.' },
  FINANCE_DEBT_HAS_SETTLEMENT: { key: 'Khoản nợ đã có thanh toán nên không thể hủy.' },
  FINANCE_DEBT_TOTAL_BELOW_SETTLED: { key: 'Tổng tiền không được nhỏ hơn số đã thanh toán.' },
  WORK_SHIFT_REQUIRED: { key: 'Bạn đang ngoài ca. Bắt đầu ca làm việc trước khi thực hiện thao tác này.' },
  FINANCE_SHIFT_REQUIRED: cashShiftRequired,
  FINANCE_SHIFT_NOT_OPEN: cashShiftRequired,
  FINANCE_AMOUNT_OVERFLOW: {
    key: 'Tổng tiền vượt phạm vi hệ thống hỗ trợ. Kiểm tra các khoản tiền hoặc thu hẹp kỳ báo cáo.',
  },
  FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED: {
    key: 'Ngày kinh doanh trước chưa chốt. Nhờ người có quyền chốt ngày trên Console, rồi thử mở ca lại.',
  },
  BILLING_ADJUSTMENT_NOT_ALLOWED: adjustmentLimit,
  BILLING_BALANCE_DUE: { key: 'Chi phí còn số tiền cần thu hoặc cần hoàn.' },
  BILLING_CHARGE_ORIGIN_CONFLICT: { key: 'Không thể đổi lượt lưu trú gốc của khoản phí này.' },
  BILLING_FOLIO_OPEN_SERVICE_ORDERS: {
    key: 'Còn đơn dịch vụ chưa hoàn tất. Hãy giao hoặc hủy đơn trước khi đóng chi phí.',
  },
  BILLING_FOLIO_REQUIRED: { key: 'Đặt phòng này có nhiều bảng chi phí. Hãy mở đúng chi phí cần xử lý rồi thử lại.' },
  BILLING_FOLIO_SERVICE_CASH_PENDING: {
    key: 'Còn tiền dịch vụ đang được nhân viên giữ. Hãy nhận tiền trong Dịch vụ trước khi chuyển công nợ hoặc đóng chi phí.',
  },
  BILLING_INVOICE_SCOPE_LOCKED: {
    key: 'Khoản phí này đã có trong hóa đơn. Không thể thay đổi trực tiếp.',
  },
  BILLING_ORDER_ROOM_REQUIRED: { key: 'Đặt phòng có nhiều phòng. Hãy chọn phòng tính tiền dịch vụ này.' },
  BILLING_RESERVATION_FOLIO_CONFLICT: { key: 'Lượt ở đã thuộc chi phí khác. Vui lòng làm mới.' },
  BILLING_RESERVATION_SETTLED: { key: 'Phòng đã quyết toán. Không thể thay đổi các khoản đã chốt.' },
  BILLING_RESERVATION_UNSETTLED: {
    key: 'Cần thu hoặc hoàn đủ từng bảng chi phí của đoàn trước khi đóng.',
  },
  BOOKING_CONFLICT: { key: 'Thao tác xung đột với dữ liệu hiện tại. Vui lòng làm mới và thử lại.' },
  EINVOICE_FINANCIAL_SCOPE_INVALID: { key: 'Chi phí của hóa đơn không còn hợp lệ. Vui lòng chọn lại.' },
  INVENTORY_ORDER_RESERVATION_NOT_IN_HOUSE: { key: 'Chỉ tính dịch vụ vào lượt lưu trú đang ở. Vui lòng chọn lại.' },
  INVENTORY_UNAVAILABLE: { key: 'Dịch vụ kho đang tạm thời không khả dụng. Vui lòng thử lại.' },
  RESERVATION_BOOKING_CHECKOUT_STARTED: {
    key: 'Đặt phòng đang trong quy trình trả phòng chung. Hãy hoàn tất hoặc hủy quy trình đó trước.',
  },
  RESERVATION_CHARGES_PENDING: { key: 'Cần ghi nhận các khoản phí trước khi tiếp tục trả phòng.' },
  RESERVATION_CHECKOUT_FINALIZED: { key: 'Lượt lưu trú đã trả phòng. Không thể hủy quy trình đã hoàn tất.' },
  RESERVATION_CHECKOUT_NOT_ACTIVE: { key: 'Không có yêu cầu trả phòng đang hoạt động. Vui lòng làm mới.' },
  RESERVATION_CHECKOUT_STARTED: {
    key: 'Lượt ở đang làm thủ tục trả phòng. Hãy hoàn tất hoặc hủy trả phòng trước khi thay đổi.',
  },
  RESERVATION_CODE_UNAVAILABLE: { key: 'Chưa thể tạo lưu trú. Vui lòng thử lại.' },
  RESERVATION_INSPECTION_PENDING: { key: 'Đang chờ kiểm phòng. Vui lòng hoàn tất kiểm phòng trước khi tiếp tục.' },
  RESERVATION_NOT_IN_HOUSE: { key: 'Lượt lưu trú không còn đang ở. Vui lòng làm mới.' },
  RESERVATION_UNAVAILABLE: { key: 'Thông tin lưu trú đang tạm thời không khả dụng. Vui lòng thử lại.' },
  RESERVATION_STALE: staleVersion,
  RESERVATION_IDEMPOTENCY_CONFLICT: replayedRequest,
  BILLING_REFUND_SOURCE_UNAVAILABLE: {
    key: 'Nguồn công nợ không còn đủ tiền đã thu để hoàn. Làm mới chi phí và chọn lại nguồn.',
  },
  EINVOICE_DUPLICATE_NUMBER: {
    key: 'Số hóa đơn đã được ghi nhận. Kiểm tra lại mẫu số, ký hiệu và số hóa đơn trên MISA.',
  },
  FINANCE_SHIFT_OVERDUE: { key: 'Ca thu ngân của ngày trước chưa đóng. Hãy đóng ca tại quầy lễ tân trước.' },
  GUEST_PROFILE_PHONE_TAKEN: (params) =>
    typeof params.guestName === 'string' && params.guestName.trim()
      ? { key: 'Số điện thoại đã thuộc khách {0}.', values: [params.guestName] }
      : { key: 'Số điện thoại đã thuộc một khách khác.' },
  FINANCE_SHIFT_CASH_INSUFFICIENT: { key: 'Tiền mặt trong ca thu ngân không đủ để chi khoản này.' },
  INVENTORY_PMS_MODE_EXTERNAL: externalPms,
  INVENTORY_STALE_VERSION: staleVersion,
  INVENTORY_STOCKTAKE_STALE: {
    key: 'Kho đã phát sinh thay đổi sau lần kiểm đếm. Phiếu chưa cập nhật tồn; hãy đếm lại trước khi tiếp tục.',
  },
  INVENTORY_IDEMPOTENCY_CONFLICT: replayedRequest,
  INVENTORY_STOCK_NEGATIVE: { key: 'Tồn kho không đủ cho thao tác này.' },
  INVENTORY_STOCK_NEGATIVE_ON_VOID: { key: 'Không thể hủy vì tồn kho sẽ bị âm.' },
  INVENTORY_DOCUMENT_NOT_DRAFT: { key: 'Phiếu đã xử lý hoặc đã hủy nên không sửa được.' },
  INVENTORY_DOCUMENT_HAS_SETTLED_DEBT: {
    key: 'Khoản phải trả của phiếu đã được thanh toán nên không thể hủy phiếu.',
  },
  INVENTORY_ORDER_PAYMENT_REQUIRED: { key: 'Đơn khách vãng lai cần chọn phương thức thanh toán khi phục vụ.' },
  INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE: { key: 'Chỉ tính dịch vụ vào đặt phòng đang ở. Vui lòng chọn lại.' },
  INVENTORY_ORDER_INVALID_TRANSITION: { key: 'Đơn không còn ở trạng thái phù hợp. Vui lòng làm mới.' },
  INVENTORY_ITEM_NOT_GOODS: { key: 'Chỉ hàng hóa mới có tồn kho.' },
  INVENTORY_ORDER_GUEST_MANAGED: { key: 'Đơn khách đặt đi theo công việc giao hàng; lễ tân chỉ có thể hủy đơn.' },
  INVENTORY_ORDER_CASH_PENDING: {
    key: 'Buồng phòng đang giữ tiền của đơn này. Lễ tân cần nhận tiền trước khi hủy đơn.',
  },
  EINVOICE_PMS_MODE_EXTERNAL: externalPms,
  EINVOICE_FOLIO_CHANGED: {
    key: 'Hóa đơn phòng đã thay đổi sau khi lập hóa đơn. Hãy xem trước hoặc xuất file lại để cập nhật rồi phát hành.',
  },
  EINVOICE_INVALID_TAX_CODE: {
    key: 'Mã số thuế phải gồm 10 chữ số, hoặc 10 chữ số kèm mã chi nhánh (0101234567-001).',
  },
  EINVOICE_INVALID_INPUT: (params) => (params.field === 'buyerEmail' ? { key: 'Email người mua không hợp lệ.' } : null),
  EINVOICE_INVALID_TRANSITION: { key: 'Hóa đơn không còn ở trạng thái phù hợp. Vui lòng làm mới.' },
  EINVOICE_PROVIDER_NOT_CONFIGURED: misaStep({ key: 'Khách sạn chưa kết nối MISA hoặc kết nối đang tắt.' }),
  EINVOICE_PROVIDER_ERROR: misaStep({ key: 'MISA từ chối hoặc chưa phản hồi. Vui lòng thử lại sau.' }),
  // The server cannot seal or open the stored MISA credentials: its e-invoice key is missing or was replaced.
  EINVOICE_UNAVAILABLE: { key: 'Máy chủ chưa sẵn sàng dùng thông tin kết nối MISA. Vui lòng liên hệ quản trị viên.' },
  EINVOICE_OUTCOME_UNKNOWN: {
    key: 'MISA có thể đã nhận lần gửi gần nhất. Hãy kiểm tra trên MISA: đã phát hành thì ghi nhận đã phát hành, chưa có thì hủy hóa đơn.',
  },
  EINVOICE_STALE_VERIFICATION: staleVerification,
  EINVOICE_VERIFICATION_COOLDOWN: cooldown,
  BOOKING_PMS_MODE_EXTERNAL: externalPms,
  // T11: an external PMS keeps the stay's money, so StayFlow takes no rate plan, surcharge, extras or settlement for it.
  RESERVATION_PMS_EXTERNAL_NO_FOLIO: {
    key: 'Khách sạn dùng PMS bên ngoài: tiền phòng, phụ phí và tài khoản ghi ở PMS đó, không ghi ở StayFlow.',
  },
  BOOKING_STALE_VERSION: staleVersion,
  BOOKING_PRICE_CHANGED: { key: 'Giá hoặc thanh toán vừa thay đổi. Vui lòng xem lại số tiền trước khi xác nhận.' },
  BOOKING_INVALID_STATE: bookingState,
  BOOKING_CHECK_IN_IN_PAST: { key: 'Giờ nhận phòng không được ở quá khứ.' },
  // The form shows the quoted amount next to the choice, so the toast only asks for the decision.
  BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED: { key: 'Có phụ thu nhận phòng sớm. Hãy chọn áp dụng hoặc bỏ qua.' },
  // A stay left on past check-out is charged at checkout; only a room move needs the extension first.
  BOOKING_EXTENSION_REQUIRED: { key: 'Khách đã ở quá giờ trả phòng. Hãy gia hạn lưu trú trước khi tiếp tục.' },
  BOOKING_ROOM_NOT_AVAILABLE: { key: 'Phòng đã có khách hoặc đang khóa trong khoảng thời gian này.' },
  BOOKING_ROOM_NOT_READY: { key: 'Phòng chưa sẵn sàng đón khách.' },
  BOOKING_ROOM_CAPACITY_EXCEEDED: { key: 'Số người vượt sức chứa tối đa của phòng.' },
  BOOKING_GUEST_ALREADY_ASSIGNED: { key: 'Khách này đã được xếp vào phòng khác của đặt phòng.' },
  GUEST_IDENTITY_ANONYMISED: { key: 'Khách đã yêu cầu xóa thông tin nên không thể sửa.' },
  GUEST_DUPLICATE_IDENTITY: { key: 'Hai người có cùng số giấy tờ nhưng thông tin khác nhau. Vui lòng kiểm tra lại.' },
  PRICING_RATE_MISSING: { key: 'Hạng phòng chưa có giá nên chưa đặt được.' },
  PRICING_PMS_MODE_EXTERNAL: { key: 'Khách sạn dùng PMS bên ngoài nên StayFlow không báo giá lưu trú.' },
  BILLING_PMS_MODE_EXTERNAL: externalPms,
  BILLING_IDEMPOTENCY_CONFLICT: replayedRequest,
  BILLING_FOLIO_CLOSED: { key: 'Chi phí này đã đóng.' },
  // A cancelled or no-show booking sends its `balance`: it still collects what it owes, nothing more.
  BILLING_PAYMENT_NOT_ALLOWED: (params) =>
    params.reason === 'HOLD_EXPIRED'
      ? { key: 'Đặt phòng giữ chỗ đã hết hạn.' }
      : typeof params.balance === 'number'
        ? { key: 'Đặt phòng đã hủy hoặc khách không đến chỉ thu tối đa số tiền còn nợ.' }
        : { key: 'Đặt phòng này không nhận thanh toán.' },
  BILLING_OTA_COLLECT_NEEDS_OTA_BOOKING: { key: 'OTA thu hộ chỉ dùng cho đặt phòng đến từ OTA.' },
  BILLING_RECEIVABLE_EXCEEDS_BALANCE: { key: 'Số tiền ghi công nợ vượt quá số còn phải thu.' },
  CONFIGURATION_STALE_VERIFICATION: staleVerification,
  CONFIGURATION_INSPECTION_MANAGER_REQUIRED: {
    key: 'Cần một quản lý đang hoạt động có quyền xem, nhận, hoàn thành công việc và xem bằng chứng trước khi bật kiểm tra sau dọn.',
  },
  CONFIGURATION_UNAVAILABLE: { key: 'Chưa kiểm tra được người phụ trách kiểm tra phòng. Vui lòng thử lại.' },
  CONFIGURATION_KEY_EXISTS: { key: 'Chính sách này vừa được tạo ở nơi khác. Vui lòng làm mới và thử lại.' },
  NOT_FOUND: incompatibleServer,
  METHOD_NOT_ALLOWED: incompatibleServer,
  NOT_ACCEPTABLE: incompatibleServer,
  UNSUPPORTED_MEDIA_TYPE: incompatibleServer,
  PAYLOAD_TOO_LARGE: tooLarge,
  INTERNAL_ERROR: { key: 'Máy chủ gặp sự cố. Vui lòng thử lại sau hoặc liên hệ quản trị viên.' },
};
function codeMessage(code: string | undefined, params: ApiErrorParams = {}): Message | null {
  const entry = isApiErrorCode(code) ? codeMessages[code] : undefined;
  return typeof entry === 'function' ? entry(params) : (entry ?? null);
}

const assistantErrors: Readonly<Record<string, Message>> = {
  CHAT_UNAUTHENTICATED: { key: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' },
  CHAT_INVALID_SCOPE: { key: 'Không xác định được khách sạn đang sử dụng. Vui lòng chọn lại khách sạn.' },
  CHAT_INVALID_INPUT: { key: 'Câu hỏi chưa hợp lệ hoặc quá dài. Vui lòng rút gọn rồi gửi lại.' },
  CHAT_INVALID_REQUEST_ID: { key: 'Không xác định được lượt gửi. Vui lòng gửi lại câu hỏi.' },
  CHAT_SENSITIVE_INPUT: {
    key: 'Câu hỏi chứa thông tin xác thực hoặc nội dung không thể gửi an toàn. Vui lòng bỏ thông tin đó rồi gửi lại.',
  },
  CHAT_EMPTY_MODEL_RESPONSE: { key: 'Dịch vụ AI chưa trả về câu trả lời. Bạn có thể thử lại.' },
  CHAT_INVALID_CONTEXT: { key: 'Chưa xử lý được ngữ cảnh hội thoại. Vui lòng bắt đầu hội thoại mới.' },
  CHAT_RESPONSE_TIMEOUT: {
    key: 'Chưa nhận được phản hồi trong thời gian chờ. Yêu cầu có thể vẫn đang xử lý; thử lại sẽ kiểm tra cùng lượt gửi.',
  },
  CHAT_STREAM_INTERRUPTED: {
    key: 'Kết nối bị gián đoạn, chưa xác nhận được kết quả. Thử lại sẽ kiểm tra cùng lượt gửi.',
  },
  CHAT_REQUEST_IN_PROGRESS: { key: 'Câu hỏi này vẫn đang được xử lý. Vui lòng chờ một lát.' },
  CHAT_CONVERSATION_BUSY: { key: 'Hội thoại đang xử lý một câu hỏi khác. Vui lòng chờ hoàn tất.' },
  CHAT_REQUEST_FAILED: { key: 'Lượt trả lời trước đã thất bại. Bạn có thể gửi lại câu hỏi.' },
  CHAT_REQUEST_IN_PROGRESS_OR_FAILED: { key: 'Lượt trả lời trước chưa hoàn tất. Vui lòng kiểm tra lại hội thoại.' },
  CHAT_REQUEST_CONFLICT: { key: 'Yêu cầu gửi lại không khớp câu hỏi ban đầu. Vui lòng gửi lại câu hỏi.' },
  CHAT_CONVERSATION_CHANGED: { key: 'Hội thoại vừa được cập nhật ở nơi khác. Vui lòng tải lại hội thoại.' },
  CHAT_LEASE_EXPIRED: { key: 'Lượt trả lời đã hết thời gian xử lý. Bạn có thể gửi lại câu hỏi.' },
  CHAT_CANCELLED: { key: 'Đã dừng câu trả lời.' },
  CHAT_QUOTA_EXCEEDED: { key: 'Hạn mức AI còn lại không đủ cho yêu cầu này.' },
  CHAT_RATE_LIMIT: { key: 'Bạn gửi câu hỏi quá nhanh. Vui lòng chờ một phút rồi gửi tiếp.' },
  CHAT_UNSUPPORTED_FACT: { key: 'Trợ lý chưa xác minh được số liệu trong câu trả lời nên chưa hiển thị kết quả.' },
  CHAT_TOOL_UNAVAILABLE: { key: 'Chưa tra cứu được dữ liệu khách sạn. Vui lòng thử lại sau.' },
  CHAT_TOOL_LIMIT: { key: 'Trợ lý chưa hoàn tất tra cứu trong giới hạn xử lý. Hãy thu hẹp câu hỏi.' },
  CHAT_MODEL_UNAVAILABLE: { key: 'Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau.' },
  CHAT_GUARDRAIL_UNAVAILABLE: { key: 'Chưa kiểm tra được yêu cầu an toàn. Vui lòng thử lại sau.' },
  CHAT_CONTEXT_LIMIT: { key: 'Ngữ cảnh hội thoại quá dài. Vui lòng bắt đầu hội thoại mới.' },
  CHAT_UNAVAILABLE: { key: 'Trợ lý tạm thời gặp lỗi xử lý. Vui lòng thử lại sau.' },
  CHAT_FORBIDDEN: { key: 'Bạn không có quyền dùng trợ lý hoặc xem dữ liệu được yêu cầu.' },
  CHAT_TOOL_DENIED: { key: 'Bạn không có quyền thực hiện tra cứu này.' },
  CHAT_NOT_FOUND: { key: 'Hội thoại hoặc thông tin tham chiếu không còn khả dụng.' },
  CHAT_UNSAFE_OUTPUT: { key: 'Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.' },
  CHAT_UNKNOWN_ALIAS: { key: 'Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.' },
  CHAT_MISSING_REFERENCE: { key: 'Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.' },
  CHAT_INVALID_REFERENCE: { key: 'Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.' },
  CHAT_INVALID_OUTPUT: { key: 'Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.' },
  CHAT_TOOL_ARGUMENTS: { key: 'Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.' },
  CHAT_UNSAFE_CONTEXT: { key: 'Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.' },
};

/** Features attach translatable copy to their errors as `detail`, such as support file rules. */
function carriedMessage(error: unknown): Message | null {
  const detail: unknown = error instanceof Error && 'detail' in error ? error.detail : null;
  return detail && typeof detail === 'object' && 'key' in detail && typeof detail.key === 'string'
    ? (detail as Message)
    : null;
}

/**
 * The one place Console chooses what a failure tells the user: backend codes first, then HTTP status.
 * Returns source copy for the caller to translate; backend and exception text is never shown.
 * `verification` marks a request that carries a one-time code (sign-in, a verified action): only there can a 401
 * mean the code itself was refused. Any other 401 is an expired session (R7-console-09).
 */
export function requestError(error: unknown, { verification = false }: { verification?: boolean } = {}): Message {
  const carried = carriedMessage(error);
  if (carried) return carried;
  if (error instanceof ApiRequestError) {
    const detail = error.error;
    if (detail.kind === 'network') return { key: 'Không kết nối được máy chủ. Vui lòng thử lại.' };
    if (detail.kind === 'http') {
      const byCode =
        (detail.code ? assistantErrors[detail.code] : undefined) ?? codeMessage(detail.code, detail.params);
      if (byCode) return byCode;
      if (detail.code?.startsWith('CHAT_'))
        return assistantErrors.CHAT_UNAVAILABLE ?? { key: 'Trợ lý tạm thời gặp lỗi xử lý. Vui lòng thử lại sau.' };
      if (detail.status === 429)
        return detail.retryAfterSeconds
          ? { key: 'Vui lòng chờ {0} giây trước khi yêu cầu mã mới.', values: [detail.retryAfterSeconds] }
          : { key: 'Vui lòng chờ một lát trước khi thử lại.' };
      if (detail.status === 401)
        return verification
          ? {
              key: 'Mã xác minh hoặc phiên đăng nhập không còn hợp lệ. Hãy yêu cầu mã mới; đăng nhập lại nếu lỗi tiếp tục.',
            }
          : { key: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
      if (detail.status === 403) return { key: 'Bạn không có quyền thực hiện thao tác này.' };
      if (detail.status === 409)
        return { key: 'Dữ liệu đã thay đổi hoặc đang được sử dụng. Vui lòng làm mới và kiểm tra lại.' };
      if (detail.status === 400) return { key: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.' };
    }
  }
  return { key: 'Chưa thể hoàn tất thao tác. Vui lòng thử lại.' };
}

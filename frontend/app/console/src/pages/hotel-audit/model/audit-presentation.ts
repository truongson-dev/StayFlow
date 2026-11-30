import type { AuditEvent } from '@repo/entities/audit';
import { permissionLabel } from '@repo/entities/access';
import { formatZonedDateTime } from '@repo/shared/lib';
import { fieldLabels, entityLabel } from './audit-copy';

type Translate = (key: string) => string;
export type PresentationContext = { event: AuditEvent; locale: string; timeZone: string; t: Translate };
const labels: Record<string, string> = {
  reminderMinutes: 'Nhắc xử lý sau',
  escalationMinutes: 'Báo quá hạn sau',
  mode: 'Chế độ ca thu ngân',
  scheduled: 'Tự lập lịch dọn khách đang ở',
  intervalDays: 'Dọn định kỳ mỗi',
  earlyCheckInPerHour: 'Nhận sớm mỗi giờ',
  lateCheckOutPerHour: 'Trả muộn mỗi giờ',
  graceMinutes: 'Miễn phụ thu trong',
  roundingBlockMinutes: 'Làm tròn theo khối',
  halfDayAfterHours: 'Tính nửa ngày sau',
  fullDayAfterHours: 'Tính cả ngày sau',
  extensionRequiredAfterHours: 'Tính đêm ở thêm sau',
  halfDayPercent: 'Nửa ngày theo giá phòng',
  fullDayPercent: 'Cả ngày theo giá phòng',
  autoApplyToFolio: 'Tự động ghi phụ thu vào folio',
  required: 'Bắt buộc kiểm tra trả phòng',
  holdMinutes: 'Giữ chỗ tạm trong',
  charge: 'Mức phí',
  percent: 'Thuế suất',
  issueMode: 'Cách phát hành',
  providerMode: 'Môi trường nhà cung cấp',
  sellerName: 'Tên người bán',
  sellerTaxCode: 'Mã số thuế',
  sellerAddress: 'Địa chỉ người bán',
  sellerPhone: 'Điện thoại người bán',
  sellerEmail: 'Email người bán',
  sellerBankAccount: 'Số tài khoản',
  sellerBankName: 'Ngân hàng',
  template: 'Mẫu số hóa đơn',
  unusedDeclarationDays: 'Xóa khai báo chưa dùng sau',
  serviceAt: 'Giờ bắt đầu dọn theo giờ khách sạn',
  start: 'Nhận phòng qua đêm từ',
  end: 'Trả phòng qua đêm trước (hôm sau)',
  businessDayClosesAt: 'Giờ chốt ngày làm việc',

  ...fieldLabels,
  origin: 'Nguồn công việc',
  category: 'Loại công việc',
  inspectionTasks: 'Số công việc kiểm phòng',
  inspectionRequired: 'Yêu cầu kiểm phòng',
  extrasTotal: 'Tổng phí phát sinh',
  lateSurcharge: 'Phụ thu trả phòng muộn',
  scheduledCheckOut: 'Ngày trả phòng dự kiến',
  changedFields: 'Các trường đã thay đổi',
  method: 'Hình thức thanh toán',
  direction: 'Thu / chi',
  roomTotal: 'Tiền phòng',
  totalAmount: 'Tổng tiền',
  paidAmount: 'Đã thanh toán',
  balance: 'Còn phải thu',
  earlyCheckInSurcharge: 'Phụ thu nhận phòng sớm',
  lateCheckOutSurcharge: 'Phụ thu trả phòng muộn',
  fee: 'Phí',
  discount: 'Giảm giá',
  voucherCode: 'Mã ưu đãi',
  ratePlan: 'Cách tính giá',
  holdExpiresAt: 'Hạn giữ phòng',
  checkInAt: 'Ngày nhận phòng',
  checkOutAt: 'Ngày trả phòng',
  expiresAt: 'Hạn lưu trú',
  // Guest do-not-disturb was removed (T4i); audit rows written before it still carry this field.
  doNotDisturbUntil: 'Không làm phiền đến',
  until: 'Đến thời điểm',
  durationMinutes: 'Thời lượng ca',
  adults: 'Người lớn',
  children: 'Trẻ em',
  rooms: 'Các phòng',
  source: 'Nguồn',
  bookingForOther: 'Đặt hộ',
  bookerChanged: 'Người đặt phòng đã thay đổi',
  stayingGuestChanged: 'Khách lưu trú đã thay đổi',
  collectedByName: 'Nhân viên đã thu tiền',
  ownerStaffName: 'Nhân viên phụ trách',
  staffName: 'Nhân viên',
  roomCode: 'Phòng',
  roomName: 'Phòng',
  roomTypeName: 'Loại phòng',
  supplierName: 'Nhà cung cấp',
  itemName: 'Hàng hóa',
  itemCode: 'Mã hàng',
  title: 'Tên công việc',
  taskTitle: 'Tên công việc',
  fromRoomId: 'Phòng trước',
  toRoomId: 'Phòng sau',
  previousRoomId: 'Phòng trước',
  fromStaffId: 'Người phụ trách trước',
  toStaffId: 'Người phụ trách sau',
  reason: 'Lý do',
  trigger: 'Nguyên nhân',
  refundAmount: 'Tiền hoàn',
  transferredAmount: 'Tiền chuyển công nợ',
  openingAmount: 'Tiền đầu ca',
  closingAmount: 'Tiền cuối ca',
  cashAmount: 'Tiền mặt',
  fullName: 'Họ tên',
  dateOfBirth: 'Ngày sinh',
  nationality: 'Quốc tịch',
  gender: 'Giới tính',
  identityNumber: 'Giấy tờ tùy thân',
  identityType: 'Loại giấy tờ',
  phone: 'Số điện thoại',
  email: 'Email',
  hotlineChanged: 'Số điện thoại đã thay đổi',
  nameChanged: 'Tên đã thay đổi',
};
const configurationNames: Record<string, string> = {
  'task.processing_sla': 'Thời hạn xử lý công việc',
  'task.manager_alerts': 'Người nhận cảnh báo điều phối',
  'task.housekeeping': 'Lịch dọn và kiểm tra sau dọn',
  'stay.check_in_out': 'Giờ nhận và trả phòng',
  'stay.overnight': 'Khung giờ qua đêm',
  'stay.surcharge': 'Phụ thu nhận sớm, trả muộn',
  'stay.checkout_inspection': 'Kiểm tra phòng khi trả phòng',
  'booking.hold': 'Giữ chỗ đặt phòng',
  'booking.deposit': 'Tiền cọc',
  'booking.no_show': 'Phí không đến',
  'tax.vat': 'Thuế VAT',
  'finance.cash_shift_mode': 'Ca thu ngân',
  'einvoice.config': 'Hóa đơn điện tử',
  'guest.identity_retention': 'Lưu giấy tờ khách',
};
/** A policy's own name for a field: `percent` is a tax rate only in `tax.vat`. */
const configurationFieldLabels: Record<string, Record<string, string>> = {
  'booking.deposit': { enabled: 'Đề nghị đặt cọc', percent: 'Tiền cọc đề nghị' },
};
const stockPaymentModes: Record<string, string> = { PAID: 'Đã trả', LATER: 'Trả sau' };
const values: Record<string, string> = {
  checkout_inspection: 'Kiểm phòng trước trả phòng',
  checkout_finalized: 'Dọn phòng sau trả phòng',
  room_status_changed: 'Dọn phòng theo trạng thái phòng',
  scheduled_housekeeping: 'Dọn phòng định kỳ',
  housekeeping_inspection: 'Kiểm tra sau dọn',
  housekeeping_rework: 'Làm lại sau kiểm tra',
  manual: 'Tạo thủ công',
  OFF: 'Không dùng ca thu ngân',
  DAILY: 'Một ca mỗi ngày',
  HANDOVER: 'Nhiều ca, bàn giao đếm tiền',
  NONE: 'Không thu phí',
  FIRST_NIGHT: 'Thu tiền đêm đầu mỗi phòng',
  ALL_NIGHTS: 'Thu toàn bộ tiền phòng',
  DEPOSIT_ONLY: 'Giữ tiền cọc đã trả',
  ON_DUTY: 'Chỉ người đang trong ca',
  ALL_ACTIVE_MANAGERS: 'Thêm quản lý đang hoạt động ngoài ca',
  MANUAL_DRAFT: 'Lập nháp, phát hành thủ công',
  SANDBOX: 'Thử nghiệm',
  PRODUCTION: 'Chính thức',
  MISA: 'MISA',
  WALKIN: 'Khách vãng lai',
  BOOKING: 'Đặt phòng',
  RECEPTION: 'Lễ tân',
  evidence: 'Bằng chứng',
  'TM/CK': 'Tiền mặt / Chuyển khoản',
  CASH: 'Tiền mặt',
  CARD: 'Thẻ',
  BANK_TRANSFER: 'Chuyển khoản',
  EWALLET: 'Ví điện tử',
  OTA_COLLECT: 'OTA thu hộ',
  ROOM: 'Ghi vào hóa đơn phòng',
  HOLD: 'Giữ phòng',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Đã nhận phòng',
  CHECKED_OUT: 'Đã trả phòng',
  NO_SHOW: 'Không đến',
  READY: 'Sẵn sàng',
  DIRTY: 'Cần dọn',
  OCCUPIED: 'Đang có khách',
  MAINTENANCE: 'Bảo trì',
  PENDING: 'Chờ xử lý',
  RECEIVED: 'Đã nhận',
  COMPLETED: 'Đã hoàn thành',
  CANCELLED: 'Đã hủy',
  EXPIRED: 'Hết hạn',
  NEW: 'Mới tạo',
  PREPARING: 'Đang chuẩn bị',
  SERVED: 'Đã phục vụ',
  OPEN: 'Đang mở',
  CLOSED: 'Đã đóng',
  POSTED: 'Đã ghi sổ',
  VOID: 'Đã hủy',
  DRAFT: 'Bản nháp',
  EXPORTED: 'Đã xuất',
  REVIEWED: 'Đã kiểm tra',
  ISSUING: 'Đang phát hành',
  AWAITING_SIGNATURE: 'Chờ ký',
  PROCESSING: 'Đang xử lý',
  ISSUED: 'Đã phát hành',
  FAILED: 'Thất bại',
  BROADCASTED: 'Chờ nhận việc',
  CLAIMED: 'Đã nhận việc',
  FORCE_ASSIGNED: 'Đã phân công',
  ESCALATED_TO_RECEPTION: 'Chuyển lễ tân xử lý',
  CANCELLED_BY_GUEST: 'Khách đã hủy',
  CANCELLED_BY_RECEPTION: 'Lễ tân đã hủy',
  HOUSE_KEEPING: 'Dọn phòng',
  SUPPLIES: 'Bổ sung đồ dùng',
  SERVING: 'Phục vụ',
  COMPLAINT: 'Phản ánh',
  EMERGENCY: 'Khẩn cấp',
  OTHER: 'Khác',
  IN: 'Thu',
  OUT: 'Chi',
  AR: 'Phải thu',
  AP: 'Phải trả',
  UNPAID: 'Chưa thanh toán',
  PARTIAL: 'Thanh toán một phần',
  PAID: 'Đã thanh toán',
  FRONT: 'Kho dịch vụ',
  INTERNAL: 'Kho nội bộ',
  PRODUCT: 'Hàng hóa',
  SERVICE: 'Dịch vụ',
  FNB: 'Ăn uống',
  MINIBAR: 'Minibar',
  SPA: 'Spa',
  LAUNDRY: 'Giặt là',
  TRANSPORT: 'Đưa đón',
  HOUR: 'Theo giờ',
  DAY: 'Theo ngày',
  OVERNIGHT: 'Qua đêm',
  PERCENT: 'Phần trăm',
  FIXED: 'Số tiền cố định',
  DIRECT: 'Trực tiếp',
  WALK_IN: 'Khách vãng lai',
  PHONE: 'Điện thoại',
  WEBSITE: 'Website',
  OTA: 'OTA',
  AGENCY: 'Đại lý',
  CLEANING_COMPLETED: 'Hoàn thành dọn phòng',
  CHECKOUT: 'Trả phòng',
  STAY_VACATED: 'Kết thúc sử dụng phòng',
  STAY_OCCUPIED: 'Bắt đầu sử dụng phòng',
  PMS: 'Đồng bộ PMS',
  MANUAL: 'Thủ công',
  MANUAL_OPERATOR: 'Thủ công',
  PROVIDER_API: 'Nhà cung cấp',
  RECONCILE: 'Đối soát',
  ROOM_PAYMENT: 'Thu tiền phòng',
  DEPOSIT: 'Tiền đặt cọc',
  REFUND: 'Hoàn tiền',
  UTILITY: 'Điện nước',
  SALARY: 'Lương',
  SUPPLIER: 'Nhà cung cấp',
  OTHER_IN: 'Thu khác',
  OTHER_OUT: 'Chi khác',
  manager: 'Quản lý',
  receptionist: 'Lễ tân',
  housekeeper: 'Buồng phòng',
  OWNER: 'Chủ khách sạn',
  STAFF: 'Nhân viên',
  GUEST: 'Khách',
  SYSTEM: 'Hệ thống',
};
const moneyFields = new Set([
  'earlyCheckInPerHour',
  'lateCheckOutPerHour',
  'extrasTotal',
  'lateSurcharge',
  'amount',
  'total',
  'totalAmount',
  'roomTotal',
  'paidAmount',
  'balance',
  'price',
  'priceDay',
  'priceFirstHour',
  'priceExtraHour',
  'priceOvernight',
  'unitCost',
  'unitPrice',
  'baseAmount',
  'vatAmount',
  'maxDiscount',
  'minSpend',
  'openingCash',
  'expectedCash',
  'countedCash',
  'variance',
  'settled',
  'fee',
  'discount',
  'earlyCheckInSurcharge',
  'lateCheckOutSurcharge',
  'refundAmount',
  'transferredAmount',
  'openingAmount',
  'closingAmount',
  'cashAmount',
]);
const dateFields = new Set([
  'scheduledCheckOut',
  'holdExpiresAt',
  'documentDate',
  'dueDate',
  'businessDate',
  'fromDate',
  'toDate',
  'validFrom',
  'validTo',
  'checkIn',
  'checkOut',
  'checkInAt',
  'checkOutAt',
  'expectedEndAt',
  'endedAt',
  'expiresAt',
  'deferredUntil',
  // Historical audit rows only (guest do-not-disturb removed).
  'doNotDisturbUntil',
  'until',
  'dateOfBirth',
]);
const referenceFields = new Set([
  'collectedBy',
  'collectedByStaffId',
  'cashCollectedBy',
  'ownerStaffId',
  'roomId',
  'roomTypeId',
  'floorId',
  'roomStatusId',
  'supplierId',
  'itemId',
  'fromRoomId',
  'toRoomId',
  'previousRoomId',
  'fromStaffId',
  'toStaffId',
]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const auditFieldLabel = (key: string): string | undefined => labels[key];
export function auditFieldValue(key: string, value: unknown, c: PresentationContext): string {
  const { event, locale, timeZone, t } = c;
  if (value == null || value === '') return t('Chưa có');
  if (
    typeof value === 'boolean' ||
    ((value === 'true' || value === 'false') &&
      ([
        'active',
        'isActive',
        'enabled',
        'cashCollected',
        'cashReceived',
        'hasVat',
        'inspectionRequired',
        'required',
        'scheduled',
        'autoApplyToFolio',
        'createAp',
        'outcomeUnknown',
        'bookingForOther',
      ].includes(key) ||
        key.endsWith('Changed')))
  )
    return t(value === true || value === 'true' ? 'Có' : 'Không');
  if (referenceFields.has(key)) {
    const link = event.links.find((link) => link.entityId === value && link.entityLabel);
    return link?.entityLabel ?? t('Tên chưa được lưu trong lịch sử');
  }
  if (dateFields.has(key) && typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value))
      return new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(value + 'T00:00:00Z'));
    if (!Number.isNaN(Date.parse(value))) return formatZonedDateTime(value, locale, timeZone);
  }
  if (
    (typeof value === 'number' || (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value))) &&
    moneyFields.has(key)
  )
    return new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(
      Number(value),
    );
  if (['deltaPct', 'vatPercent', 'percent', 'halfDayPercent', 'fullDayPercent'].includes(key))
    return `${new Intl.NumberFormat(locale).format(Number(value))}%`;
  if (key === 'value' && event.actionCode.startsWith('pricing.voucher.')) {
    const type =
      event.details.voucherType ??
      event.details.type ??
      (event.changes.type as { after?: unknown; before?: unknown } | undefined)?.after ??
      (event.changes.type as { before?: unknown } | undefined)?.before;
    if (type === 'PERCENT') return `${new Intl.NumberFormat(locale).format(Number(value))}%`;
    if (type === 'FIXED') return auditFieldValue('amount', value, c);
    return `${new Intl.NumberFormat(locale).format(Number(value))} (${t('Đơn vị chưa được lưu')})`;
  }
  if (key === 'rooms' && Array.isArray(value) && value.every((item) => typeof item === 'string'))
    return new Intl.NumberFormat(locale).format(value.length);
  if (Array.isArray(value)) return value.map((item) => auditFieldValue(key, item, c)).join('\n') || t('Chưa có');
  if (typeof value === 'object') {
    const policy = typeof event.details.key === 'string' ? configurationFieldLabels[event.details.key] : undefined;
    return (
      Object.entries(value)
        .filter(
          ([field, item]) =>
            labels[field] &&
            (!field.endsWith('Id') || event.links.some((link) => link.entityId === item && link.entityLabel)),
        )
        .map(([field, item]) => `${t(policy?.[field] ?? labels[field]!)}: ${auditFieldValue(field, item, c)}`)
        .join(' · ') || t('Nội dung chi tiết không được lưu')
    );
  }
  if (typeof value === 'number') return new Intl.NumberFormat(locale).format(value);
  const text = String(value);
  if (uuid.test(text)) return t('Tên chưa được lưu trong lịch sử');
  if (key === 'changedFields') return labels[text] ? t(labels[text]!) : t('Thông tin cá nhân');
  if (['permission_codes', 'delegatable_permission_codes', 'permissions', 'grants', 'delegations'].includes(key)) {
    const name = permissionLabel(text, t);
    return name === text ? t('Quyền chưa có tên hiển thị') : name;
  }
  const enumFields = new Set([
    'status',
    'category',
    'type',
    'group',
    'source',
    'mode',
    'issueMode',
    'providerMode',
    'role_codes',
    'roleCodes',
    'endReason',
    'trigger',
    'paymentMethod',
    'payMethod',
    'method',
    'settlement',
    'purpose',
    'charge',
    'ratePlan',
    'origin',
    'direction',
    'kind',
    'store',
    'provider',
  ]);
  // A stock receipt is paid on the spot or later; its own wording, not the invoice status of the same code.
  if (key === 'paymentMode') {
    return t(stockPaymentModes[text] ?? 'Giá trị chưa có tên hiển thị');
  }
  if (enumFields.has(key)) {
    const label = values[text] ?? values[text.toUpperCase()];
    return label ? t(label) : t('Giá trị chưa có tên hiển thị');
  }
  // Stored business names, public codes and free text are data, never translation keys.
  return text;
}
/** Only snapshots carried by the event are used; current catalog names never rewrite history. */
export function auditContext(event: AuditEvent, t: Translate): string {
  if (event.actionCode.startsWith('configuration.') && typeof event.details.key === 'string')
    return t(configurationNames[event.details.key] ?? 'Cấu hình');
  const links = event.links.filter((link) => link.entityLabel && ['room', 'booking'].includes(link.entityType));
  const unique = [...new Map(links.map((link) => [link.entityType + link.entityId, link])).values()];
  if (unique.length) return unique.map((link) => `${t(entityLabel(link.entityType))} ${link.entityLabel}`).join(' · ');
  const target =
    event.links.find((link) => link.entityType === event.targetType && link.entityLabel) ??
    event.links.find((link) => link.entityLabel && ['room_type', 'staff', 'supplier'].includes(link.entityType));
  const label =
    target?.entityLabel ??
    event.details.taskTitle ??
    event.details.name ??
    event.details.code ??
    (event.changes.name as { after?: unknown } | undefined)?.after ??
    (event.changes.code as { after?: unknown } | undefined)?.after;
  return typeof label === 'string' && !uuid.test(label)
    ? `${t(entityLabel(target?.entityType ?? event.targetType))} ${label}`
    : '';
}
function businessSummary(c: PresentationContext): string {
  const { event, t } = c;
  const amount = event.details.amount;
  if (amount != null) return `${t('Số tiền')}: ${auditFieldValue('amount', amount, c)}`;
  const preferred = [
    'status',
    'roomId',
    'priceDay',
    'price',
    'total',
    'amount',
    'expectedEndAt',
    'role_codes',
    'permission_codes',
  ];
  const key = preferred.find((key) => event.changes[key]);
  if (key) {
    const change = event.changes[key] as {
      before?: unknown;
      after?: unknown;
      beforeLabel?: string;
      afterLabel?: string;
    };
    if (change.before == null)
      return `${t(labels[key]!)}: ${change.afterLabel ?? auditFieldValue(key, change.after, c)}`;
    return `${t(labels[key]!)}: ${change.beforeLabel ?? auditFieldValue(key, change.before, c)} → ${change.afterLabel ?? auditFieldValue(key, change.after, c)}`;
  }
  if (event.details.category)
    return `${t('Loại công việc')}: ${auditFieldValue('category', event.details.category, c)}`;
  return '';
}
export function auditVisibleDetails(event: AuditEvent): Array<[string, unknown]> {
  const hidden = new Set([
    'bookingCode',
    'code',
    'roomCode',
    'roomName',
    'roomTypeName',
    'name',
    'reason',
    'collectedBy',
    'collectedByStaffId',
    'cashCollectedBy',
    'collectedByName',
    'scope',
  ]);
  const rows = Object.entries(event.details).filter(
    ([key, value]) => labels[key] && !hidden.has(key) && !key.endsWith('Id') && value != null && !event.changes[key],
  );
  if (event.details.collectedByName) rows.push(['collectedByName', event.details.collectedByName]);
  else if (event.details.collectedBy || event.details.collectedByStaffId) rows.push(['collectedByName', null]);
  return rows;
}

export function auditBusinessSummary(c: PresentationContext): string {
  const summary = businessSummary(c);
  const origin = typeof c.event.details.origin === 'string' ? values[c.event.details.origin] : undefined;
  return [origin ? c.t(origin) : '', summary].filter(Boolean).join(' · ');
}

/** Explain only comparable stored amounts, never infer a missing baseline or a voucher unit. */
export function auditChangeDelta(
  key: string,
  before: unknown,
  after: unknown,
  c: PresentationContext,
): string | undefined {
  const numeric = (value: unknown) =>
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)
        ? Number(value)
        : NaN;
  const start = numeric(before);
  const end = numeric(after);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return;
  const difference = end - start;
  const direction = c.t(difference > 0 ? 'Tăng' : 'Giảm');
  if (moneyFields.has(key)) {
    const amount = auditFieldValue(key, Math.abs(difference), c);
    const percentage =
      start > 0
        ? ` (${new Intl.NumberFormat(c.locale, { maximumFractionDigits: 1 }).format((Math.abs(difference) / start) * 100)}%)`
        : '';
    return `${direction} ${amount}${percentage}`;
  }
  if (['deltaPct', 'vatPercent', 'percent', 'halfDayPercent', 'fullDayPercent'].includes(key))
    return `${direction} ${new Intl.NumberFormat(c.locale).format(Math.abs(difference))} ${c.t('điểm phần trăm')}`;
}

export function auditDetailChanges(event: AuditEvent): Array<[string, Record<string, unknown>]> {
  const priority = [
    'status',
    'roomId',
    'ownerStaffId',
    'priceDay',
    'price',
    'amount',
    'total',
    'cashCollected',
    'cashReceived',
  ];
  return Object.entries(event.changes)
    .filter((entry): entry is [string, Record<string, unknown>] => {
      const [key, value] = entry;
      if (!labels[key] || !value || typeof value !== 'object' || Array.isArray(value)) return false;
      const change = value as Record<string, unknown>;
      return (
        change.changed === true ||
        (('before' in change || 'after' in change) && JSON.stringify(change.before) !== JSON.stringify(change.after))
      );
    })
    .sort(
      ([a], [b]) =>
        (priority.includes(a) ? priority.indexOf(a) : priority.length) -
        (priority.includes(b) ? priority.indexOf(b) : priority.length),
    );
}

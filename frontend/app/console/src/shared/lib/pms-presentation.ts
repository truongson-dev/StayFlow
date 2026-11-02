import type { Translate } from '@repo/shared/i18n';

/*
 * Labels for PMS codes the backend sends as strings: rate plans, voucher types, room business states, dashboard
 * exceptions and night-audit findings, plus the booking status tone. Booking status, room status and source labels are
 * shared by every app in `@repo/entities/booking` (C20). Values are Vietnamese source keys translated at render; an
 * unknown code is shown as sent so a new backend value is never hidden. Presentation only.
 */
type PillTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const bookingStatusTones: Record<string, PillTone> = {
  HOLD: 'warning',
  CONFIRMED: 'info',
  CHECKED_IN: 'success',
  CHECKED_OUT: 'neutral',
  CANCELLED: 'danger',
  NO_SHOW: 'danger',
};
const bookingRoomStatusTones: Record<string, PillTone> = { IN_HOUSE: 'success', PENDING: 'info' };
const ratePlans: Record<string, string> = { HOUR: 'Theo giờ', DAY: 'Theo ngày', OVERNIGHT: 'Qua đêm' };
export const voucherTypeLabels: Readonly<Record<'PERCENT' | 'FIXED', string>> = {
  PERCENT: 'Phần trăm',
  FIXED: 'Số tiền cố định',
};
const businessStates: Record<string, string> = {
  RESERVED: 'Chờ nhận phòng',
  ARRIVING: 'Sắp đến hôm nay',
  DEPARTING: 'Trả phòng hôm nay',
  OVERDUE: 'Quá giờ trả phòng',
};
const dashboardExceptions: Record<string, string> = {
  HOUSEKEEPING_OPEN: 'Buồng phòng',
  MAINTENANCE_OPEN: 'Bảo trì chưa xong',
  DEBTS_UNSETTLED: 'Công nợ',
  STOCK_LOW: 'Hàng sắp hết',
};
const nightAuditKinds: Record<string, string> = {
  OCCUPIED_NO_GUEST: 'Phòng có khách nhưng không có lưu trú',
  AVAILABLE_WITH_GUEST: 'Phòng trống nhưng còn khách đang ở',
  HOUSEKEEPING_OVER_24H: 'Việc buồng phòng chưa xong quá 24 giờ',
  OVERDUE_CHECKOUT: 'Lưu trú quá giờ trả phòng',
  CASH_SHIFT_NOT_CLOSED: 'Ca thu ngân ngày trước chưa đóng',
  EINVOICE_STUCK: 'Hóa đơn điện tử bị treo quá 24 giờ',
};

const label = (labels: Readonly<Record<string, string>>, code: string, translate: Translate) =>
  Object.hasOwn(labels, code) ? translate(labels[code]!) : code;

export const bookingStatusTone = (code: string): PillTone =>
  Object.hasOwn(bookingStatusTones, code) ? bookingStatusTones[code]! : 'neutral';
/** The tone of one room's status in a booking; a status without its own tone reads neutral. */
export const bookingRoomStatusTone = (code: string): PillTone =>
  Object.hasOwn(bookingRoomStatusTones, code) ? bookingRoomStatusTones[code]! : 'neutral';
export const ratePlanLabel = (code: string, translate: Translate) => label(ratePlans, code, translate);
export const businessStateLabel = (code: string, translate: Translate) => label(businessStates, code, translate);
export const dashboardExceptionLabel = (code: string, translate: Translate) =>
  label(dashboardExceptions, code, translate);
export const nightAuditKindLabel = (code: string, translate: Translate) => label(nightAuditKinds, code, translate);

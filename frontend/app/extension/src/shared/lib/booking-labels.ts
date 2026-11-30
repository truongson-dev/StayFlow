import {
  formatBusinessDate as formatSharedBusinessDate,
  formatMoney,
  formatZonedDate,
  formatZonedTimeDate,
  zonedDate,
  zonedTime,
} from '@repo/shared/lib';
import { getUiDateLocale, translateCount, translateUi } from './ui-language';

/** A VND amount in the reader's separators. */
export const formatUiMoney = (amount: number) => formatMoney(amount, getUiDateLocale());

/**
 * A business date (`YYYY-MM-DD`) as the reader's numeric day, month and year (dd/MM/yyyy in Vietnamese), like the
 * date pickers and `formatStayDay`; it is a calendar day, so no zone shifts it.
 */
export const formatBusinessDate = (date: string) => formatSharedBusinessDate(date, getUiDateLocale());

/*
 * The one date-time text of every desk screen (B93, shared with the console): the hotel's wall clock, never the
 * device's, as `HH:mm dd/MM/yyyy` (R5-10: time first), 24-hour and without seconds. A screen without the booking's
 * zone at hand reads it with `accommodationTimeZone`.
 */

/** The hotel's wall-clock calendar day of an instant, `dd/MM/yyyy`. */
export const formatStayDay = (instant: string | number | Date, timeZone: string) =>
  formatZonedDate(instant, getUiDateLocale(), timeZone);

/** The hotel's 24-hour wall-clock hour and minute of an instant, `HH:mm`. */
export const formatStayClock = (instant: string | number | Date, timeZone: string) => zonedTime(instant, timeZone);

/** The reader's weekday at the hotel's wall clock, used beside a full stay date rather than replacing it. */
export const formatStayWeekday = (instant: string | number | Date, timeZone: string) => {
  const locale = getUiDateLocale();
  const value = new Intl.DateTimeFormat(locale, { timeZone, weekday: 'long' }).format(new Date(instant));
  return value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
};

/** Calendar nights in the hotel zone; DST and the device zone cannot add or remove a night. */
export function stayNightCount(from: string | number | Date, to: string | number | Date, timeZone: string) {
  const start = Date.parse(`${zonedDate(from, timeZone)}T00:00:00Z`);
  const end = Date.parse(`${zonedDate(to, timeZone)}T00:00:00Z`);
  return Math.max(1, Math.round((end - start) / 86_400_000));
}

/** One operational sentence: enough urgency for reception without exposing booking management. */
export function checkoutCountdownLabel(checkOut: string | number | Date, now = Date.now()) {
  const remaining = new Date(checkOut).getTime() - now;
  const elapsed = Math.abs(remaining);
  if (elapsed < 60_000) return translateUi(remaining >= 0 ? 'Sắp đến giờ trả phòng' : 'Quá giờ trả phòng');
  const [unit, count] =
    elapsed >= 48 * 3_600_000
      ? (['{0} ngày', Math.floor(elapsed / 86_400_000)] as const)
      : elapsed >= 3_600_000
        ? (['{0} giờ', Math.floor(elapsed / 3_600_000)] as const)
        : (['{0} phút', Math.ceil(elapsed / 60_000)] as const);
  const duration = translateCount(unit, count);
  return translateUi(remaining >= 0 ? 'Còn {0} đến lúc trả phòng' : 'Đã quá giờ trả phòng {0}', duration);
}

/**
 * An instant as the hotel's wall-clock `HH:mm dd/MM/yyyy`, so staff abroad still read hotel time. R5-10: every desk
 * screen, lists included, writes the year; a stay range that does not fit one line wraps instead.
 */
export function formatStayTime(instant: string | number | Date, timeZone: string): string {
  return formatZonedTimeDate(instant, getUiDateLocale(), timeZone);
}

// Booking status, room status and source labels are shared by every app in `@repo/entities/booking` (C20).
const paymentMethods: Record<string, string> = {
  CASH: 'Tiền mặt',
  CARD: 'Thẻ',
  BANK_TRANSFER: 'Chuyển khoản',
  EWALLET: 'Ví điện tử',
  OTA_COLLECT: 'OTA thu hộ',
  DIRECT_BILL: 'Công nợ trực tiếp',
};
const chargeTypes: Record<string, string> = {
  ROOM: 'Tiền phòng',
  DISCOUNT: 'Giảm giá',
  SURCHARGE: 'Phụ thu',
  SERVICE: 'Dịch vụ',
  EXTRA: 'Phát sinh',
  ADJUSTMENT: 'Điều chỉnh',
  CANCELLATION_FEE: 'Phí hủy',
};
const serviceOrderTypes: Record<string, string> = {
  FNB: 'Ăn uống',
  SPA: 'Spa',
  LAUNDRY: 'Giặt ủi',
  TRANSPORT: 'Đưa đón',
  OTHER: 'Khác',
};
/** Known codes are localized; an unknown code from a newer backend stays readable as is. */
const label = (labels: Record<string, string>) => (code: string) => (labels[code] ? translateUi(labels[code]) : code);
export const paymentMethodLabel = label(paymentMethods);
export const chargeTypeLabel = label(chargeTypes);
export const serviceOrderTypeLabel = label(serviceOrderTypes);

/** Room identity for narrow operational headings; booking codes remain separate metadata. */
export function roomListLabel(codes: readonly string[], fallback?: string | null): string {
  return codes.length ? translateUi('Phòng {0}', codes.join(', ')) : fallback || translateUi('Chưa xếp phòng');
}

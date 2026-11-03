import { bookingSourceLabels } from '@repo/entities/booking';
import {
  revenueOriginCountHint,
  revenueOriginCountLabel,
  type ReportCell,
  type ReportColumnKind,
} from '@repo/entities/report';
import type { Translate } from '@repo/shared/i18n';
import { addDays, daysBetween, formatMoney, monthStart } from '@repo/shared/lib';
// Relative on purpose: this model runs under the root Vitest config, which has no `@/` alias.
import {
  actorTypeLabels,
  agingBucketLabels,
  contentColumnWidth,
  debtKindLabels,
  followToday,
  voucherTypeLabels,
} from '../../../shared/lib';

/** Backend limit (reporting/domain/model/Report.kt): inclusive ranges of 1 to 366 business days. */
export const MAX_REPORT_DAYS = 366;

export interface BusinessRange {
  start: string;
  end: string;
}

/**
 * R5-07: reports open on month to date, the 1st of the business date's month through the business date, the period
 * hotel accounting closes and the default of PMS manager reports (OPERA's Manager Report, Cloudbeds' "Month to Date"
 * reports). A 30-day window mostly showed days before a new hotel opened. On the 1st, month to date would be the
 * open day alone, so the range also takes in the month just ended.
 */
export function defaultReportRange(today: string): BusinessRange {
  const start = monthStart(today);
  return { start: start === today ? monthStart(addDays(today, -1)) : start, end: today };
}

/**
 * The range a report shows: the shared default range, except that the monthly revenue report opens on the year to
 * date (R6 Low: month to date gave it a single row), as PMS monthly statistics do (OPERA's Manager Report year to
 * date column, Cloudbeds' "Year to Date" period). A range the viewer picked is shown as it is.
 */
export function reportRange(key: string | undefined, range: BusinessRange, today: string): BusinessRange {
  const untouched = defaultReportRange(today);
  if (key !== 'revenue-monthly' || range.start !== untouched.start || range.end !== untouched.end) return range;
  const yearStart = `${today.slice(0, 4)}-01-01`;
  return { start: yearStart < untouched.start ? yearStart : untouched.start, end: today };
}

/**
 * Historical night audit defaults to yesterday on the hotel calendar. This does not imply accounting close.
 */
export const previousCalendarDate = (today: string) => addDays(today, -1);

/**
 * When the hotel day turns over on an open page: the untouched default range becomes the new day's default, a range
 * that still ended on the old day ends on the new one, and a range the viewer chose stays.
 */
export function followReportRange(range: BusinessRange, previous: string, today: string): BusinessRange {
  const untouched = defaultReportRange(previous);
  if (range.start === untouched.start && range.end === untouched.end) return defaultReportRange(today);
  return followToday(range, previous, today);
}

/** The historical audit's default follows yesterday on the calendar; a picked date stays. */
export const followPreviousCalendarDate = (date: string, previous: string, today: string) =>
  date === previousCalendarDate(previous) ? previousCalendarDate(today) : date;

/** Room-status checks: room statuses keep no history, so they only run on the live audit of today. */
const liveOnlyAuditChecks: ReadonlySet<string> = new Set(['OCCUPIED_NO_GUEST', 'AVAILABLE_WITH_GUEST']);

/**
 * R6-web-05: historical calendar-window checks exclude room statuses, whose history cannot be reconstructed.
 * This flag is independent of Finance accounting close.
 */
export function auditedChecks(audit: {
  asOf?: string;
  generatedAt: string;
  summary: Readonly<Record<string, number>>;
}): {
  historical: boolean;
  checks: [string, number][];
} {
  const historical = audit.asOf !== undefined && Date.parse(audit.asOf) < Date.parse(audit.generatedAt);
  const checks = Object.entries(audit.summary).filter(([kind]) => !historical || !liveOnlyAuditChecks.has(kind));
  return { historical, checks };
}

/** Whether the backend accepts the range; checked before asking so an invalid range never leaves the page. */
export function isReportRangeValid({ start, end }: BusinessRange): boolean {
  const days = daysBetween(start, end) + 1;
  return days >= 1 && days <= MAX_REPORT_DAYS;
}

/*
 * Some text columns carry backend codes rather than names: booking sources, voucher types, debt kinds and aging
 * buckets and the actor type shown when a cash shift opener has no name. Known codes get a label; anything else is
 * hotel data.
 */
const codeLabels: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  source: Object.fromEntries(Object.entries(bookingSourceLabels).map(([code, label]) => [code, label.key])),
  type: voucherTypeLabels,
  kind: debtKindLabels,
  agingBucket: agingBucketLabels,
  openedBy: actorTypeLabels,
};

/**
 * B38/B57/B72/B75: the date basis of each report (reporting/application/service/ReportRunner.kt), shown under its
 * title so nobody reads a stay-night revenue figure as money collected or compares it with a period of another basis.
 */
/** A real Booking/group and a native room stay are revenue origins, never receipt counts. */
export const revenueOriginHint = revenueOriginCountHint.key;

export const reportBasisLabels: Readonly<Record<string, string>> = {
  'revenue-daily':
    'Doanh thu trước VAT theo từng đêm khách ở; dịch vụ, phụ thu, điều chỉnh và phí hủy/không đến theo ngày ghi phí. Dòng tổng đếm mỗi hồ sơ một lần trong kỳ, không cộng số lượt của từng ngày. Đây không phải tiền thực thu.',
  'revenue-monthly':
    'Doanh thu trước VAT theo từng đêm khách ở; dịch vụ, phụ thu, điều chỉnh và phí hủy/không đến theo ngày ghi phí. Dòng tổng đếm mỗi hồ sơ một lần trong kỳ, không cộng số lượt của từng ngày. Đây không phải tiền thực thu.',
  occupancy:
    'Mỗi phòng qua đêm tính một lần trong ngày. Thuê trong ngày được tính riêng, không vào OCC, ADR và RevPAR. Phòng sẵn có loại phòng ngừng bán tại cuối ngày; không suy số phòng lịch sử từ hiện tại.',
  'by-room-type':
    'Phòng-đêm và tiền phòng theo ngày ở, giữ hạng phòng đã phục vụ từng đêm. Thuê trong ngày có doanh thu nhưng không có phòng-đêm.',
  'by-source':
    'Doanh thu trước VAT theo nguồn, cùng cơ sở từng đêm khách ở và ngày ghi phí hủy/không đến như báo cáo doanh thu. Chia tiền giữa các phòng không đổi nguồn doanh thu.',
  guests:
    'Nhóm theo người đặt hoặc khách chính của hồ sơ có doanh thu trong kỳ, gồm phí hủy/không đến. Lượt ở và số đêm chỉ tính hồ sơ đã có khách ở; số đêm là toàn bộ đêm được chấp nhận của hồ sơ, không cắt theo khoảng báo cáo.',
  services: 'Doanh số khi phục vụ; điều chỉnh sau đó ghi vào ngày thao tác, giữ lịch sử các ngày trước.',
  inventory:
    'Tồn cuối kỳ và giá nhập gần nhất tại cuối kỳ. Nhập/xuất theo chứng từ còn hiệu lực; tên và trạng thái mặt hàng theo hiện tại.',
  debts: 'Công nợ chưa tất toán tại thời điểm xem, không phụ thuộc khoảng ngày.',
  'cash-shifts': 'Ca thu ngân đã đóng có ngày kinh doanh trong khoảng ngày.',
  vouchers: 'Lượt dùng mã giảm giá trong khoảng ngày, theo thời điểm áp dụng.',
  tax: 'Hóa đơn điện tử đã phát hành trong khoảng ngày, theo ngày phát hành.',
};

/** Presentation labels only: keys, values, export payload and backend count semantics remain authoritative. */
export function reportColumnLabel(reportKey: string | undefined, column: { key: string; label: string }): string {
  if (column.key === 'bookings') return revenueOriginCountLabel.key;
  if (reportKey === 'by-room-type' && column.key === 'nights') return 'Phòng-đêm';
  if (reportKey === 'guests' && column.key === 'nights') return 'Đêm theo hồ sơ';
  if (reportKey === 'guests' && column.key === 'stays') return 'Lượt lưu trú ghi nhận';
  return column.label;
}

export function reportTitle(key: string, title: string): string {
  return key === 'by-source' ? 'Doanh thu theo nguồn' : title;
}

/** Text columns (names, notes) wrap past this width instead of widening the table. */
const TEXT_COLUMN_MAX_PX = 240;

/**
 * B82: the narrowest a report column may get, its widest cell or header, so money and periods are never cut off;
 * a table wider than its card scrolls sideways. Free text columns stop at {@link TEXT_COLUMN_MAX_PX} and wrap.
 */
export function reportColumnMinWidth(
  kind: ReportColumnKind,
  header: string,
  cells: readonly string[],
  help = false,
): number {
  return contentColumnWidth(header, cells, { help, ...(kind === 'text' ? { max: TEXT_COLUMN_MAX_PX } : {}) });
}

/** The reader's date formats; the page passes the R5-10 helpers `formatBusinessDate` and `formatBusinessMonth`. */
export interface ReportDates {
  /** A business date `YYYY-MM-DD`. */
  day: (date: string) => string;
  /** The month of a business date `YYYY-MM-DD`. */
  month: (date: string) => string;
}

// Dates and months travel as ISO text cells (daily and monthly periods, due dates, issue dates).
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const isoMonth = /^\d{4}-\d{2}$/;

/**
 * Display text of one report cell: money in VND, percents with one decimal, counts grouped, ISO dates and months
 * in the reader's format, text as sent.
 */
export function formatReportCell(
  columnKey: string,
  kind: ReportColumnKind,
  cell: ReportCell | undefined,
  locale: string,
  translate: Translate,
  dates: ReportDates,
): string {
  if (cell === null || cell === undefined || cell === '') return '—';
  if (typeof cell === 'string') {
    const label = codeLabels[columnKey]?.[cell];
    if (label) return translate(label);
    if (isoDay.test(cell)) return dates.day(cell);
    if (isoMonth.test(cell)) return dates.month(`${cell}-01`);
    return cell;
  }
  if (kind === 'money') return formatMoney(cell, locale);
  if (kind === 'percent') return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(cell)}%`;
  return new Intl.NumberFormat(locale).format(cell);
}

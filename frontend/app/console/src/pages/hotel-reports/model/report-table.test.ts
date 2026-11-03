import { describe, expect, it } from 'vitest';
import {
  auditedChecks,
  defaultReportRange,
  followPreviousCalendarDate,
  followReportRange,
  previousCalendarDate,
  reportRange,
  formatReportCell,
  isReportRangeValid,
  reportBasisLabels,
  reportColumnMinWidth,
  reportColumnLabel,
  reportTitle,
  revenueOriginHint,
} from './report-table';

const translate = (key: string) => `«${key}»`;
const spaces = (text: string) => text.replace(/\s/g, ' ');
const dates = { day: (date: string) => `day:${date}`, month: (date: string) => `month:${date}` };

describe('report table', () => {
  it('defaults to month to date and accepts at most 366 inclusive days (R5-07)', () => {
    expect(defaultReportRange('2026-09-25')).toEqual({ start: '2026-09-01', end: '2026-09-25' });
    expect(defaultReportRange('2026-10-02')).toEqual({ start: '2026-10-01', end: '2026-10-02' });
    // The 1st alone would be a single open day: the month just ended comes along.
    expect(defaultReportRange('2026-10-01')).toEqual({ start: '2026-09-01', end: '2026-10-01' });
    expect(defaultReportRange('2027-01-01')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
    expect(isReportRangeValid({ start: '2026-09-25', end: '2026-09-25' })).toBe(true);
    expect(previousCalendarDate('2026-10-01')).toBe('2026-09-30');
    expect(isReportRangeValid({ start: '2025-09-25', end: '2026-09-25' })).toBe(true);
    expect(isReportRangeValid({ start: '2025-09-24', end: '2026-09-25' })).toBe(false);
    expect(isReportRangeValid({ start: '2026-09-26', end: '2026-09-25' })).toBe(false);
  });

  it('opens the monthly revenue report on the year to date, other reports and picked ranges as they are', () => {
    const today = '2026-10-05';
    expect(reportRange('revenue-monthly', defaultReportRange(today), today)).toEqual({
      start: '2026-01-01',
      end: '2026-10-05',
    });
    // On 1 January the default already reaches back into December.
    expect(reportRange('revenue-monthly', defaultReportRange('2027-01-01'), '2027-01-01')).toEqual({
      start: '2026-12-01',
      end: '2027-01-01',
    });
    expect(reportRange('revenue-daily', defaultReportRange(today), today)).toEqual(defaultReportRange(today));
    const picked = { start: '2026-09-01', end: '2026-09-30' };
    expect(reportRange('revenue-monthly', picked, today)).toBe(picked);
  });

  it('follows the hotel day on an open page unless the viewer picked dates', () => {
    // The untouched default becomes the new day's default, even across the 1st.
    expect(followReportRange(defaultReportRange('2026-10-04'), '2026-10-04', '2026-10-05')).toEqual(
      defaultReportRange('2026-10-05'),
    );
    expect(followReportRange(defaultReportRange('2026-11-01'), '2026-11-01', '2026-11-02')).toEqual({
      start: '2026-11-01',
      end: '2026-11-02',
    });
    // A range of the viewer's that still ended on the old day ends on the new one; any other stays.
    expect(followReportRange({ start: '2026-09-15', end: '2026-10-04' }, '2026-10-04', '2026-10-05')).toEqual({
      start: '2026-09-15',
      end: '2026-10-05',
    });
    const chosen = { start: '2026-09-01', end: '2026-09-30' };
    expect(followReportRange(chosen, '2026-10-04', '2026-10-05')).toBe(chosen);
    expect(followPreviousCalendarDate('2026-10-03', '2026-10-04', '2026-10-05')).toBe('2026-10-04');
    expect(followPreviousCalendarDate('2026-09-20', '2026-10-04', '2026-10-05')).toBe('2026-09-20');
  });

  it('formats cells by column kind and labels only known codes', () => {
    expect(spaces(formatReportCell('revenue', 'money', 1_250_000, 'vi-VN', translate, dates))).toBe('1.250.000 ₫');
    expect(formatReportCell('occupancy', 'percent', 45.5, 'vi-VN', translate, dates)).toBe('45,5%');
    expect(formatReportCell('sold', 'number', 1200, 'en-US', translate, dates)).toBe('1,200');
    // R5-01: a tax rate is a percent column, so 8 reads "8%".
    expect(formatReportCell('vatPercent', 'percent', 8, 'vi-VN', translate, dates)).toBe('8%');
    expect(formatReportCell('source', 'text', 'AGODA', 'vi-VN', translate, dates)).toBe('«Agoda»');
    expect(formatReportCell('guest', 'text', 'AGODA', 'vi-VN', translate, dates)).toBe('AGODA');
    expect(formatReportCell('type', 'text', 'FIXED', 'vi-VN', translate, dates)).toBe('«Số tiền cố định»');
    expect(formatReportCell('kind', 'text', 'AP', 'vi-VN', translate, dates)).toBe('«Phải trả»');
    expect(formatReportCell('openedBy', 'text', 'STAFF', 'vi-VN', translate, dates)).toBe('«Nhân viên»');
    // B94: aging buckets are labelled with their days.
    expect(formatReportCell('agingBucket', 'text', 'current', 'vi-VN', translate, dates)).toBe('«Chưa đến hạn»');
    expect(formatReportCell('agingBucket', 'text', '1-30', 'vi-VN', translate, dates)).toBe('«Quá hạn 1–30 ngày»');
    expect(formatReportCell('dueDate', 'text', null, 'vi-VN', translate, dates)).toBe('—');
    expect(formatReportCell('occupancy', 'percent', null, 'vi-VN', translate, dates)).toBe('—');
    expect(formatReportCell('revpar', 'money', null, 'vi-VN', translate, dates)).toBe('—');
    expect(formatReportCell('available', 'number', null, 'vi-VN', translate, dates)).toBe('—');
  });

  it('shows ISO dates and months in the reader format, never as raw ISO text', () => {
    expect(formatReportCell('date', 'text', '2026-10-04', 'vi-VN', translate, dates)).toBe('day:2026-10-04');
    expect(formatReportCell('period', 'text', '2026-10', 'vi-VN', translate, dates)).toBe('month:2026-10-01');
    expect(formatReportCell('invoiceNo', 'text', '0000123', 'vi-VN', translate, dates)).toBe('0000123');
  });

  it('states the date basis of every backend report', () => {
    expect(Object.keys(reportBasisLabels).sort()).toEqual(
      [
        'revenue-daily',
        'revenue-monthly',
        'occupancy',
        'by-room-type',
        'by-source',
        'services',
        'inventory',
        'guests',
        'debts',
        'cash-shifts',
        'vouchers',
        'tax',
      ].sort(),
    );
    // Accrual revenue and occupancy without out-of-order rooms (B38, B57).
    expect(reportBasisLabels['revenue-daily']).toBe(reportBasisLabels['revenue-monthly']);
    expect(reportBasisLabels['revenue-daily']).toContain('từng đêm khách ở');
    expect(reportBasisLabels.occupancy).toContain('ngừng bán');
    // Every revenue figure agrees with the daily report and the night audit (B38).
    expect(reportBasisLabels['by-source']).toContain('từng đêm khách ở');
    expect(reportBasisLabels.guests).toContain('số đêm');
    // Fees on their posting date for every booking, day use apart from rooms sold (B72, B75).
    for (const key of ['revenue-daily', 'by-source', 'guests'])
      expect(reportBasisLabels[key]).toContain('phí hủy/không đến');
    expect(reportBasisLabels.occupancy).toContain('Thuê trong ngày');
    expect(Object.values(reportBasisLabels).join(' ')).not.toContain('đã chốt');
  });

  it('labels actual revenue origins without relabeling them as people or financial receipts', () => {
    expect(reportColumnLabel('revenue-daily', { key: 'bookings', label: 'Số đặt phòng' })).toBe(
      'Số đặt phòng / lưu trú',
    );
    expect(reportColumnLabel('guests', { key: 'nights', label: 'Số đêm' })).toBe('Đêm theo hồ sơ');
    expect(reportColumnLabel('by-room-type', { key: 'nights', label: 'Số đêm' })).toBe('Phòng-đêm');
    expect(reportColumnLabel('tax', { key: 'vat', label: 'Thuế VAT' })).toBe('Thuế VAT');
    expect(reportTitle('by-source', 'Đặt phòng theo nguồn')).toBe('Doanh thu theo nguồn');
    expect(revenueOriginHint).toContain('không phải số khách hay số phiếu thu');
  });

  it('sizes a column to its widest cell or header and caps free text (B82)', () => {
    const money = reportColumnMinWidth('money', 'Doanh thu', ['1.740.000 ₫', '12.345.678.900 ₫']);
    expect(money).toBeGreaterThanOrEqual('12.345.678.900 ₫'.length * 8);
    expect(reportColumnMinWidth('money', 'Tiền phòng trong ngày', ['0 ₫'])).toBeGreaterThanOrEqual(
      'Tiền phòng trong ngày'.length * 8,
    );
    expect(reportColumnMinWidth('money', 'VAT', ['1 ₫', '22 ₫'])).toBeLessThan(money);
    expect(reportColumnMinWidth('text', 'Khách', ['Công ty TNHH Du lịch và Thương mại Rất Dài Ở Hà Nội'])).toBe(240);
  });
});

describe('auditedChecks (R6-web-05)', () => {
  const summary = { OCCUPIED_NO_GUEST: 0, AVAILABLE_WITH_GUEST: 0, OVERDUE_CHECKOUT: 2, CASH_SHIFT_NOT_CLOSED: 1 };
  it('keeps every check of the live audit', () => {
    const live = { generatedAt: '2026-10-05T10:00:00Z', asOf: '2026-10-05T10:00:00Z', summary };
    expect(auditedChecks(live)).toEqual({ historical: false, checks: Object.entries(summary) });
    expect(auditedChecks({ generatedAt: live.generatedAt, summary }).historical).toBe(false);
  });
  it('leaves the room-status checks out of a historical day frozen at its end', () => {
    const historical = { generatedAt: '2026-10-05T10:00:00Z', asOf: '2026-10-04T17:00:00Z', summary };
    expect(auditedChecks(historical)).toEqual({
      historical: true,
      checks: [
        ['OVERDUE_CHECKOUT', 2],
        ['CASH_SHIFT_NOT_CLOSED', 1],
      ],
    });
  });
});

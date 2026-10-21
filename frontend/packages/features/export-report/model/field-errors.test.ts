import { describe, expect, it } from 'vitest';
import { exportReportFieldErrors, reportPeriodFieldErrors } from './field-errors';

describe('exportReportFieldErrors', () => {
  it('reports an invalid range on the range field', () => {
    expect(exportReportFieldErrors(false)).toEqual({
      range: { key: 'Khoảng ngày không hợp lệ: tối đa 366 ngày và ngày bắt đầu không sau ngày kết thúc.' },
    });
    expect(exportReportFieldErrors(true)).toEqual({});
  });
});

describe('reportPeriodFieldErrors', () => {
  it('accepts up to 366 days that end by today', () => {
    expect(reportPeriodFieldErrors({ start: '2026-01-01', end: '2026-10-29' }, '2026-10-29')).toEqual({});
  });

  it('refuses a reversed, future or longer period', () => {
    expect(reportPeriodFieldErrors({ start: '2026-10-29', end: '2026-10-28' }, '2026-10-29').range).toBeDefined();
    expect(reportPeriodFieldErrors({ start: '2026-10-29', end: '2026-10-30' }, '2026-10-29').range).toBeDefined();
    expect(reportPeriodFieldErrors({ start: '2025-10-28', end: '2026-10-29' }, '2026-10-29').range).toBeDefined();
  });
});

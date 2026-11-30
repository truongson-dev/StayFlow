import { describe, expect, it } from 'vitest';
import type { Report } from '@repo/entities/report';
import { lowerLead, previousReportRange, reportAxisLabel, reportComparison, reportOverview } from './report-overview';

function report(key: string, columns: Report['columns'], rows: Report['rows'], totals: Report['totals'] = {}): Report {
  return { key, title: key, from: '2026-10-01', to: '2026-10-22', columns, rows, totals };
}
const revenueColumns: Report['columns'] = [
  { key: 'period', label: 'Period', kind: 'text' },
  ...['revenue', 'room', 'service', 'discount', 'adjustment'].map((key) => ({
    key,
    label: key,
    kind: 'money' as const,
  })),
];
describe('report overview', () => {
  it('uses authoritative totals, not daily counts or averaged ratios', () => {
    const data = report(
      'occupancy',
      [
        { key: 'date', label: 'Date', kind: 'text' },
        { key: 'occupancy', label: 'OCC', kind: 'percent' },
      ],
      [
        { date: '2026-10-01', occupancy: 10 },
        { date: '2026-10-02', occupancy: 90 },
      ],
      { occupancy: 70 },
    );
    expect(reportOverview(data)?.metrics[0]?.value).toBe(70);
    data.totals.occupancy = null;
    expect(reportOverview(data)?.metrics[0]?.value).toBeNull();
  });
  it('retains negative corrections, zero dates and missing days without inventing values', () => {
    const data = report('revenue-daily', revenueColumns, [
      { period: '2026-10-01', revenue: 0 },
      { period: '2026-10-02', revenue: -200 },
      { period: '2026-10-03', revenue: null },
    ]);
    const result = reportOverview(data);
    expect(result?.points.map((point) => point.value)).toEqual([0, -200, null]);
    expect(result?.peak).toBeNull();
    expect(result?.allZero).toBe(false);
    expect(result?.metrics[0]?.value).toBeNull();
  });
  it('tells an all-zero period apart from missing observations and an empty report', () => {
    expect(
      reportOverview(report('revenue-daily', revenueColumns, [{ period: '2026-10-01', revenue: 0 }]))?.allZero,
    ).toBe(true);
    expect(
      reportOverview(report('revenue-daily', revenueColumns, [{ period: '2026-10-01', revenue: null }]))?.hasValues,
    ).toBe(false);
    expect(reportOverview(report('revenue-daily', revenueColumns, []))).toBeNull();
  });
  it('shows discounts as deductions without treating all revenue components as positive shares', () => {
    const result = reportOverview(
      report('revenue-daily', revenueColumns, [{ period: '2026-10-01', revenue: 85 }], {
        room: 100,
        service: 0,
        discount: 10,
        adjustment: -5,
        revenue: 85,
      }),
    );
    expect(result?.breakdown.map((item) => item.value)).toEqual([100, 0, -10, -5]);
  });
  it('discloses ties rather than inventing a unique best period', () => {
    const result = reportOverview(
      report('revenue-daily', revenueColumns, [
        { period: '2026-10-01', revenue: 200 },
        { period: '2026-10-02', revenue: 200 },
      ]),
    );
    expect(result?.peakTies).toBe(2);
  });
  it('ranks a bounded category preview while preserving original report rows', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ item: `Item ${i}`, revenue: i }));
    const result = reportOverview(
      report(
        'services',
        [
          { key: 'item', label: 'Item', kind: 'text' },
          { key: 'revenue', label: 'Revenue', kind: 'money' },
        ],
        rows,
      ),
    );
    expect(result?.truncated).toBe(true);
    expect(result?.points.map((point) => point.value)).toEqual([9, 8, 7, 6, 5, 4, 3, 2]);
    expect(rows[0]?.revenue).toBe(0);
  });
  it('does not combine receivable and payable into a misleading net KPI', () => {
    const result = reportOverview(
      report(
        'debts',
        [
          { key: 'party', label: 'Party', kind: 'text' },
          { key: 'remaining', label: 'Remaining', kind: 'money' },
        ],
        [
          { kind: 'AR', party: 'Guest', remaining: 20 },
          { kind: 'AP', party: 'Supplier', remaining: 30 },
        ],
        { remaining: 50 },
      ),
    );
    expect(result?.metrics).toEqual([]);
  });
  it('does not fabricate analytics for unknown report contracts', () => {
    expect(reportOverview(report('future-report', revenueColumns, [{ revenue: 20 }]))).toBeNull();
  });
});

describe('report period comparisons', () => {
  it('uses adjacent equally long civil-date windows across year and leap-month boundaries', () => {
    expect(previousReportRange('revenue-daily', { start: '2026-01-01', end: '2026-01-01' })).toEqual({
      start: '2025-12-31',
      end: '2025-12-31',
    });
    expect(previousReportRange('occupancy', { start: '2024-03-01', end: '2024-03-02' })).toEqual({
      start: '2024-02-28',
      end: '2024-02-29',
    });
    expect(previousReportRange('revenue-monthly', { start: '2026-10-01', end: '2026-10-22' })).toEqual({
      start: '2026-09-09',
      end: '2026-09-30',
    });
    expect(previousReportRange('services', { start: '2026-10-01', end: '2026-10-22' })).toBeNull();
    expect(previousReportRange('occupancy', { start: '2026-10-22', end: '2026-10-01' })).toBeNull();
  });
  it('compares zero and negative authoritative totals by absolute amount, without dividing by the baseline', () => {
    const current = report('revenue-daily', revenueColumns, [{ revenue: 10 }], { revenue: 10, room: 0, service: -5 });
    const previous = {
      ...current,
      from: '2026-09-09',
      to: '2026-09-30',
      totals: { revenue: 0, room: -5, service: -10 },
    };
    expect([...reportComparison(current, previous)!.deltas]).toEqual([
      ['revenue', 10],
      ['room', 5],
      ['service', 5],
    ]);
  });
  it('preserves missing comparisons and rejects stale report keys/windows and empty previous data', () => {
    const current = report('revenue-daily', revenueColumns, [{ revenue: 10 }], { revenue: 10, room: null });
    const previous = { ...current, from: '2026-09-09', to: '2026-09-30', totals: { revenue: null, room: 0 } };
    expect(reportComparison(current, previous)).toBeNull();
    expect(reportComparison(current, undefined)).toBeNull();
    expect(reportComparison(current, { ...previous, rows: [], totals: { revenue: 0 } })).toBeNull();
    expect(reportComparison(current, { ...previous, key: 'revenue-monthly', totals: { revenue: 0 } })).toBeNull();
    expect(reportComparison(current, { ...previous, from: '2026-09-08', totals: { revenue: 0 } })).toBeNull();
  });
  it('subtracts authoritative occupancy percentages in percentage points, never sums row ratios', () => {
    const current = report(
      'occupancy',
      [
        { key: 'date', label: 'Date', kind: 'text' },
        { key: 'occupancy', label: 'OCC', kind: 'percent' },
      ],
      [
        { date: '2026-10-01', occupancy: 80 },
        { date: '2026-10-02', occupancy: 20 },
      ],
      { occupancy: 60 },
    );
    const previous = { ...current, from: '2026-09-09', to: '2026-09-30', totals: { occupancy: 40 } };
    expect(reportComparison(current, previous)?.deltas.get('occupancy')).toBe(20);
  });
});

describe('report chart labels', () => {
  it('shortens daily axes while retaining the year for monthly axes', () => {
    expect(reportAxisLabel('2026-10-22', 'vi-VN')).toBe('22/10');
    expect(reportAxisLabel('2026-10', 'vi-VN')).toBe('10/2026');
    expect(reportAxisLabel(null, 'vi-VN')).toBeUndefined();
  });
  it('does not display a zero discount as negative zero', () => {
    const overview = reportOverview(
      report('revenue-daily', revenueColumns, [{ period: '2026-10-01', revenue: 0 }], { discount: 0 }),
    );
    const discount = overview?.breakdown.find((metric) => metric.column.key === 'discount');
    expect(discount?.value).toBe(0);
    expect(Object.is(discount?.value, -0)).toBe(false);
  });
});

describe('lowerLead', () => {
  it('lowers the first letter of a label read inside a sentence and leaves an opening abbreviation alone', () => {
    expect(lowerLead('Tiền phòng', 'vi')).toBe('tiền phòng');
    expect(lowerLead('Công suất phòng (OCC)', 'vi')).toBe('công suất phòng (OCC)');
    expect(lowerLead('VAT trên doanh thu', 'vi')).toBe('VAT trên doanh thu');
    expect(lowerLead('', 'vi')).toBe('');
  });
});

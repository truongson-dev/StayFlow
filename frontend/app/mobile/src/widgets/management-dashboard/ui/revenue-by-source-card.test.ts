import { describe, expect, it } from 'vitest';
import { summarizeRevenueSources } from './revenue-source';

describe('owner revenue by source', () => {
  it('keeps only walk-in and direct booking revenue from API data', () => {
    const summary = summarizeRevenueSources([
      { source: 'WALKIN', bookings: 2, revenue: 1_250_000 },
      { source: 'DIRECT', bookings: 1, revenue: 750_000 },
      { source: 'BOOKING_COM', bookings: 9, revenue: 9_000_000 },
      { source: 'AGODA', bookings: 9, revenue: 8_000_000 },
    ]);

    expect(summary.total).toBe(2_000_000);
    expect(summary.rows.map((row) => row.label)).toEqual(['Khách vãng lai', 'Đặt trực tiếp']);
    expect(summary.rows.map((row) => row.percentage)).toEqual([62.5, 37.5]);
  });

  it('keeps the zero-valued source visible and never divides by zero', () => {
    const oneSource = summarizeRevenueSources([{ source: 'direct_booking', bookings: 1, revenue: 680_000 }]);
    expect(oneSource.rows.map((row) => [row.revenue, row.percentage])).toEqual([
      [0, 0],
      [680_000, 100],
    ]);

    const empty = summarizeRevenueSources([]);
    expect(empty.total).toBe(0);
    expect(empty.rows.map((row) => row.percentage)).toEqual([0, 0]);
  });
});

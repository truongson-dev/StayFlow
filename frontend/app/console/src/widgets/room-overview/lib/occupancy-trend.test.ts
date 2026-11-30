import { expect, it } from 'vitest';
import type { KpiDay } from '@repo/entities/report';
import { occupancyTrend } from './occupancy-trend';

const day = (date: string, sold: number, available: number): KpiDay => ({
  date,
  sold,
  available,
  revenue: 0,
  occupancy: available ? Math.round((sold / available) * 1000) / 10 : 0,
  adr: 0,
  revpar: 0,
  dayUse: 0,
  dayUseRevenue: 0,
});

it('splits each business day into rooms sold and rooms left, labelled by the business date', () => {
  const trend = occupancyTrend([day('2026-10-04', 12, 40), day('2026-10-05', 0, 40)], 'vi-VN');
  expect(trend).toEqual([
    { key: '2026-10-04', label: expect.any(String), values: { occupied: 12, vacant: 28 } },
    { key: '2026-10-05', label: expect.any(String), values: { occupied: 0, vacant: 40 } },
  ]);
  // R5-10: the standard dd/MM of the business date, never moved by a zone.
  expect(trend.map((point) => point.label)).toEqual(['04/10', '05/10']);
  // An overbooked day never draws negative vacancy.
  expect(occupancyTrend([day('2026-10-06', 41, 40)], 'vi-VN')[0]?.values.vacant).toBe(0);
  expect(occupancyTrend([], 'vi-VN')).toEqual([]);
});

it('omits unknown historical capacity instead of drawing zero vacant rooms', () => {
  const unknown = { ...day('2026-10-04', 12, 40), available: null, occupancy: null, revpar: null };
  expect(occupancyTrend([unknown], 'vi-VN')).toEqual([]);
  expect(occupancyTrend([unknown, day('2026-10-05', 3, 8)], 'vi-VN')).toEqual([
    { key: '2026-10-05', label: '05/10', values: { occupied: 3, vacant: 5 } },
  ]);
});

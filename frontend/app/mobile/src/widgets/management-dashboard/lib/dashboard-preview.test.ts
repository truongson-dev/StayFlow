import { describe, expect, it } from 'vitest';
import { dashboardSchema, reportSchema } from '@repo/entities/report';
import { developmentDashboard, developmentOccupancyReport } from './dashboard-preview';

describe('development dashboard preview', () => {
  it('provides valid room, revenue and source data', () => {
    const dashboard = dashboardSchema.parse(developmentDashboard('2026-11-16'));

    expect(dashboard.rooms.total).toBe(30);
    expect(dashboard.kpi.days).toHaveLength(7);
    expect(dashboard.sources).toHaveLength(2);
  });

  it('provides a valid chart report', () => {
    const report = reportSchema.parse(developmentOccupancyReport('2026-11-01', '2026-11-16'));

    expect(report.rows).toHaveLength(7);
    expect(report.totals.roomRevenue).toBeGreaterThan(0);
  });
});

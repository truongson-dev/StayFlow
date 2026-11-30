import type { Dashboard, Report } from '@repo/entities/report';
import { addDays } from '@repo/shared/lib';

const revenue = [22_500_000, 25_800_000, 24_200_000, 28_600_000, 30_400_000, 34_800_000, 31_500_000];
const sold = [24, 27, 25, 28, 29, 30, 28];

export function developmentDashboard(today: string): Dashboard {
  const days = revenue.map((amount, index) => {
    const date = addDays(today, index - revenue.length + 1);
    const rooms = sold[index]!;
    const dayUse = index % 3;
    const dayUseRevenue = dayUse * 350_000;
    return {
      date,
      sold: rooms,
      available: 30,
      revenue: amount,
      occupancy: Math.round((rooms / 30) * 1000) / 10,
      adr: Math.round(amount / rooms),
      revpar: Math.round(amount / 30),
      dayUse,
      dayUseRevenue,
    };
  });
  const roomRevenue = days.reduce((total, day) => total + day.revenue, 0);
  const dayUseRevenue = days.reduce((total, day) => total + day.dayUseRevenue, 0);
  const totalSold = days.reduce((total, day) => total + day.sold, 0);
  return {
    date: today,
    kpi: {
      from: days[0]!.date,
      to: today,
      sold: totalSold,
      available: 30 * days.length,
      revenue: roomRevenue,
      occupancy: Math.round((totalSold / (30 * days.length)) * 1000) / 10,
      adr: Math.round(roomRevenue / totalSold),
      revpar: Math.round(roomRevenue / (30 * days.length)),
      days,
      dayUse: days.reduce((total, day) => total + day.dayUse, 0),
      dayUseRevenue,
    },
    rooms: {
      total: 30,
      byStatus: { READY: 2, OCCUPIED: 24, DIRTY: 4, MAINTENANCE: 0 },
      byBusinessState: { ARRIVING: 12, DEPARTING: 6, OVERDUE: 2 },
    },
    exceptions: [
      { key: 'HOUSEKEEPING_OPEN', count: 6 },
      { key: 'MAINTENANCE_OPEN', count: 2 },
      { key: 'STOCK_LOW', count: 4 },
    ],
    attention: {
      items: [
        { key: 'ARRIVING', count: 12 },
        { key: 'DEPARTING', count: 6 },
        { key: 'OVERDUE', count: 2 },
        { key: 'RESERVED', count: 0 },
        { key: 'HOUSEKEEPING_OPEN', count: 6 },
        { key: 'MAINTENANCE_OPEN', count: 2 },
        { key: 'DEBTS_UNSETTLED', count: 0 },
        { key: 'STOCK_LOW', count: 4 },
      ],
    },
    revenue: days.map((day) => ({ date: day.date, revenue: day.revenue + day.dayUseRevenue })),
    sources: [
      { source: 'WALKIN', bookings: 22, revenue: 25_800_000 },
      { source: 'DIRECT', bookings: 45, revenue: 56_700_000 },
    ],
  };
}

export function developmentOccupancyReport(from: string, to: string): Report {
  const dashboard = developmentDashboard(to);
  const rows = dashboard.kpi.days
    .filter((day) => day.date >= from && day.date <= to)
    .map((day) => ({
      date: day.date,
      roomRevenue: day.revenue + day.dayUseRevenue,
      sold: day.sold,
      occupancy: day.occupancy,
    }));
  return {
    key: 'occupancy',
    title: 'Công suất phòng',
    from,
    to,
    columns: [
      { key: 'date', label: 'Ngày', kind: 'text' },
      { key: 'roomRevenue', label: 'Doanh thu phòng', kind: 'money' },
      { key: 'sold', label: 'Phòng bán', kind: 'number' },
      { key: 'occupancy', label: 'Công suất', kind: 'percent' },
    ],
    rows,
    totals: { roomRevenue: rows.reduce((total, row) => total + Number(row.roomRevenue), 0) },
  };
}

export function developmentRevenueSources(): Dashboard['sources'] {
  return developmentDashboard('2026-01-01').sources;
}

export function dashboardHasContent(data: Dashboard | undefined) {
  return Boolean(
    data &&
    (data.rooms.total > 0 ||
      data.kpi.revenue !== 0 ||
      data.kpi.dayUseRevenue !== 0 ||
      data.kpi.days.length > 0 ||
      data.sources.length > 0),
  );
}

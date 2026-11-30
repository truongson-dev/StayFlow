import { describe, expect, it } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  dashboardQueryOptions,
  dashboardSchema,
  nightAuditSchema,
  nightAuditQueryOptions,
  reportCatalogQueryOptions,
  reportQueryOptions,
  reportSchema,
} from './index';

// Shapes of reporting/adapter/inbound/web/response/ReportingResponses.kt as Jackson writes them.
const day = {
  date: '2026-09-25',
  sold: 5,
  available: 21,
  revenue: 4_000_000,
  occupancy: 23.8,
  adr: 800_000,
  revpar: 190_476,
  dayUse: 1,
  dayUseRevenue: 150_000,
};
const dashboardSample = {
  date: '2026-09-25',
  kpi: {
    from: '2026-09-19',
    to: '2026-09-25',
    sold: 5,
    available: 147,
    revenue: 4_000_000,
    occupancy: 3.4,
    adr: 800_000,
    revpar: 27_211,
    days: [day],
    dayUse: 1,
    dayUseRevenue: 150_000,
  },
  rooms: { total: 21, byStatus: { READY: 2, OCCUPIED: 5 }, byBusinessState: { ARRIVING: 1 } },
  exceptions: [
    { key: 'HOUSEKEEPING_OPEN', count: 2 },
    { key: 'STOCK_LOW', count: 0 },
  ],
  attention: {
    items: [
      { key: 'ARRIVING', count: 1 },
      { key: 'STOCK_LOW', count: 0 },
    ],
  },
  revenue: [{ date: '2026-09-25', revenue: 4_000_000 }],
  sources: [{ source: 'AGODA', bookings: 1, revenue: 940_000 }],
};
const figures = {
  sold: 1,
  available: 2,
  occupancy: 50.0,
  adr: 300_000,
  revpar: 150_000,
  bookings: 2,
  room: 300_000,
  service: 40_000,
  surcharge: 0,
  discount: 0,
  adjustment: 0,
  fees: 200_000,
  revenue: 540_000,
  vat: 34_000,
  dayUse: 1,
  overnightRevenue: 150_000,
  dayUseRevenue: 150_000,
};
const emptyAudit = {
  date: '2026-09-24',
  generatedAt: '2026-09-25T00:00:00Z',
  summary: {},
  total: 0,
  items: [],
  figures: {
    ...figures,
    sold: 0,
    occupancy: 0,
    adr: 0,
    revpar: 0,
    bookings: 0,
    room: 0,
    service: 0,
    fees: 0,
    revenue: 0,
    vat: 0,
    dayUse: 0,
    overnightRevenue: 0,
    dayUseRevenue: 0,
  },
};
const occupancyReport = {
  key: 'occupancy',
  title: 'Công suất phòng (OCC / ADR / RevPAR)',
  from: '2026-09-22',
  to: '2026-09-25',
  columns: [
    { key: 'date', label: 'Ngày', kind: 'text' },
    { key: 'sold', label: 'Phòng bán', kind: 'number' },
    { key: 'occupancy', label: 'Công suất phòng (OCC)', kind: 'percent' },
    { key: 'adr', label: 'Giá phòng bình quân (ADR)', kind: 'money' },
  ],
  rows: [{ date: '2026-09-22', sold: 1, occupancy: 33.3, adr: 300_000 }],
  totals: { sold: 1, occupancy: 41.7, adr: 300_000 },
};

it('preserves explicit stay history gaps and treats missing older-server coverage as unknown', () => {
  const old = nightAuditSchema.parse(emptyAudit);
  expect(old.stayHistoryComplete).toBeUndefined();
  expect(old.stayHistoryKnownFrom).toBeUndefined();
  const result = nightAuditSchema.parse({
    ...emptyAudit,
    stayHistoryComplete: false,
    stayHistoryKnownFrom: '2026-09-25T03:00:00Z',
    items: [
      {
        kind: 'OVERDUE_CHECKOUT',
        roomId: 'room',
        roomCode: '101',
        bookingId: null,
        bookingCode: null,
        referenceId: null,
        since: '2026-09-25T03:00:00Z',
        reservationId: 'native',
        reservationCode: 'ABC12345',
      },
    ],
  });
  expect(result.stayHistoryComplete).toBe(false);
  expect(result.stayHistoryKnownFrom).toBe('2026-09-25T03:00:00Z');
  expect(result.items[0]).toMatchObject({ bookingId: null, reservationId: 'native', reservationCode: 'ABC12345' });
});

describe('report entity', () => {
  it('parses the dashboard, a report with lower-case column kinds and a night audit', () => {
    expect(dashboardSchema.parse(dashboardSample).kpi.days[0]?.occupancy).toBe(23.8);
    // B75: day use is counted and earned apart from rooms sold.
    expect(
      dashboardSchema.safeParse({ ...dashboardSample, kpi: { ...dashboardSample.kpi, dayUse: undefined } }).success,
    ).toBe(false);
    expect(reportSchema.parse(occupancyReport).columns.map((c) => c.kind)).toEqual([
      'text',
      'number',
      'percent',
      'money',
    ]);
    expect(
      reportSchema.safeParse({ ...occupancyReport, columns: [{ key: 'a', label: 'A', kind: 'MONEY' }] }).success,
    ).toBe(false);
    const audit = nightAuditSchema.parse({
      date: '2026-09-25',
      generatedAt: '2026-09-25T16:00:00.123Z',
      asOf: '2026-09-25T16:00:00.123Z',
      summary: { OCCUPIED_NO_GUEST: 0, AVAILABLE_WITH_GUEST: 1 },
      total: 1,
      items: [
        {
          kind: 'AVAILABLE_WITH_GUEST',
          roomId: 'room-1',
          roomCode: '101',
          bookingId: 'b-1',
          bookingCode: 'BK-0001',
          referenceId: null,
          since: null,
        },
      ],
      figures,
    });
    expect(audit.items[0]?.roomCode).toBe('101');
    const capped = nightAuditSchema.parse({
      ...audit,
      summary: { HOUSEKEEPING_OVER_24H: 250 },
      total: 250,
      truncated: true,
    });
    expect(capped.total).toBe(250);
    expect(capped.truncated).toBe(true);
    expect(capped.items).toHaveLength(1);
    // The same cells as the date's daily revenue and occupancy rows (B38).
    expect(audit.figures).toEqual(figures);
    expect(nightAuditSchema.safeParse({ ...emptyAudit, figures: undefined }).success).toBe(false);
    // A closed date is judged at its end; a server without `asOf` still parses.
    expect(nightAuditSchema.parse({ ...emptyAudit, asOf: '2026-09-24T17:00:00Z' }).asOf).toBe('2026-09-24T17:00:00Z');
    expect(nightAuditSchema.parse(emptyAudit).asOf).toBeUndefined();
    expect(nightAuditSchema.safeParse({ ...emptyAudit, asOf: '2026-09-24' }).success).toBe(false);
  });

  it('retains unknown historical capacity without losing known revenue or sold rooms', () => {
    const unknown = { available: null, occupancy: null, revpar: null };
    const dashboard = dashboardSchema.parse({
      ...dashboardSample,
      kpi: {
        ...dashboardSample.kpi,
        ...unknown,
        days: dashboardSample.kpi.days.map((day) => ({ ...day, ...unknown })),
      },
    });
    expect(dashboard.kpi.available).toBeNull();
    expect(dashboard.kpi.days[0]?.occupancy).toBeNull();
    expect(dashboard.kpi.sold).toBe(dashboardSample.kpi.sold);
    expect(dashboard.kpi.adr).toBe(dashboardSample.kpi.adr);
    expect(nightAuditSchema.parse({ ...emptyAudit, figures: { ...figures, ...unknown } }).figures.revpar).toBeNull();
  });

  it('accepts signed service corrections and unknown report cells', () => {
    const report = reportSchema.parse({
      ...occupancyReport,
      key: 'services',
      rows: [{ qty: -2, revenue: -100000, available: null }],
      totals: { qty: -2, revenue: -100000 },
    });
    expect(report.rows[0]?.revenue).toBe(-100000);
    expect(report.rows[0]?.available).toBeNull();
  });

  it('asks each endpoint of the hotel with its date or range', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        const path = new URL(String(url)).pathname;
        urls.push(String(url));
        return Response.json(
          path.endsWith('/dashboard')
            ? dashboardSample
            : path.endsWith('/night-audit')
              ? emptyAudit
              : path.endsWith('/reports')
                ? [{ key: 'occupancy', title: occupancyReport.title, group: 'Công suất' }]
                : occupancyReport,
        );
      },
    });
    const cache = new QueryClient();
    const deps = { client, sessionScope: 's', accommodationId: 'hotel/1' };
    await cache.fetchQuery(dashboardQueryOptions(deps, '2026-09-25'));
    await cache.fetchQuery(dashboardQueryOptions(deps, null));
    expect((await cache.fetchQuery(reportCatalogQueryOptions(deps)))[0]?.group).toBe('Công suất');
    await cache.fetchQuery(reportQueryOptions(deps, 'occupancy', { from: '2026-09-22', to: '2026-09-25' }));
    expect((await cache.fetchQuery(nightAuditQueryOptions(deps, '2026-09-24'))).total).toBe(0);
    expect(urls).toEqual([
      'https://api.test/api/reporting/accommodations/hotel%2F1/dashboard?date=2026-09-25',
      'https://api.test/api/reporting/accommodations/hotel%2F1/dashboard',
      'https://api.test/api/reporting/accommodations/hotel%2F1/reports',
      'https://api.test/api/reporting/accommodations/hotel%2F1/reports/occupancy?from=2026-09-22&to=2026-09-25',
      'https://api.test/api/reporting/accommodations/hotel%2F1/night-audit?date=2026-09-24',
    ]);
    cache.clear();
  });
});

it('never labels previous report data as a newly selected report while its response is pending', async () => {
  const cache = new QueryClient();
  let release!: (value: Response) => void;
  let started!: () => void;
  const requested = new Promise<void>((resolve) => {
    started = resolve;
  });
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) =>
      String(url).includes('/occupancy?')
        ? Response.json(occupancyReport)
        : new Promise<Response>((resolve) => {
            release = resolve;
            started();
          }),
  });
  const d = { client, sessionScope: 's', accommodationId: 'h' };
  const dates = { from: '2026-09-22', to: '2026-09-25' };
  const observer = new QueryObserver(cache, reportQueryOptions(d, 'occupancy', dates));
  const stop = observer.subscribe(() => {});
  await observer.refetch();
  expect(observer.getCurrentResult().data?.key).toBe('occupancy');
  observer.setOptions(reportQueryOptions(d, 'services', dates));
  expect(observer.getCurrentResult().data).toBeUndefined();
  expect(observer.getCurrentResult().isPending).toBe(true);
  await requested;
  release(Response.json({ ...occupancyReport, key: 'services' }));
  await observer.refetch();
  expect(observer.getCurrentResult().data?.key).toBe('services');
  stop();
  cache.clear();
});

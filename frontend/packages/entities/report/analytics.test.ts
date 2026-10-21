import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import {
  cashAnalyticsQueryOptions,
  cashAnalyticsSchema,
  demandAnalyticsQueryOptions,
  demandAnalyticsSchema,
  guestAnalyticsQueryOptions,
  guestAnalyticsSchema,
  isAnalyticsRangeError,
} from './index';

// Shapes of reporting/adapter/inbound/web/response/ReportingResponses.kt as Jackson writes them.
const period = {
  from: '2026-06-30T17:00:00Z',
  to: '2026-09-28T16:59:00Z',
  previousFrom: '2026-04-02T17:00:00Z',
  previousTo: '2026-06-30T16:59:00Z',
};
const share = (key: string, count: number, percent: number, label: string | null = null) => ({
  key,
  count,
  percent,
  label,
});
const notice = { code: 'GUEST_SMALL_PARTIES', tone: 'INFO', params: { percent: 71 } };
const guests = {
  period,
  bookings: 27,
  enough: true,
  notices: [notice, { code: 'GUEST_LONGER_STAY', tone: 'INFO', params: { nationality: 'US', nights: 3.2, ratio: 2 } }],
  nationalities: [share('VN', 14, 70), share('US', 6, 30)],
  ageBands: [share('A18_29', 10, 50), share('A60_PLUS', 10, 50)],
  genders: [share('male', 16, 80), share('female', 4, 20)],
  sources: [share('DIRECT', 11, 55), share('ZALO', 9, 45)],
};
const cash = {
  period,
  enough: true,
  notices: [{ code: 'CASH_RECEIVABLE_OPEN', tone: 'CAUTION', params: { amount: 300_000 } }],
  income: 6_000_000,
  expense: 1_600_000,
  unit: 'WEEK',
  buckets: [{ from: '2026-06-30T17:00:00Z', until: '2026-07-05T17:00:00Z', income: 500_000, expense: 0 }],
  expenses: [share('SUPPLIER', 5, 62), share('SALARY', 3, 38)],
  methods: [share('CASH', 6, 50), share('BANK_TRANSFER', 6, 50)],
};
const demand = {
  period,
  bookings: 27,
  enough: true,
  notices: [{ code: 'DEMAND_TOP_ROOM_TYPE', tone: 'INFO', params: { roomTypeId: 'rt', name: 'Deluxe', percent: 60 } }],
  heatmap: [{ month: '2026-07', cells: [40, 50, null, 30, 80, 90, 20] }],
  leadTimes: [share('SAME_DAY', 2, 10), share('DAYS_1_3', 18, 90)],
  roomTypes: [share('rt', 12, 60, 'Deluxe'), share('OTHER', 8, 40)],
};

describe('analytics entity', () => {
  it('parses the three responses as the backend writes them', () => {
    expect(guestAnalyticsSchema.parse(guests).notices[1]?.params.nights).toBe(3.2);
    expect(cashAnalyticsSchema.parse(cash).buckets[0]?.income).toBe(500_000);
    expect(demandAnalyticsSchema.parse(demand).heatmap[0]?.cells[2]).toBeNull();
    expect(demandAnalyticsSchema.parse(demand).roomTypes[0]?.label).toBe('Deluxe');
  });

  it('keeps a notice or share code the page does not know yet instead of refusing the response', () => {
    const parsed = guestAnalyticsSchema.parse({
      ...guests,
      notices: [{ code: 'GUEST_NEW_CODE', tone: 'LOUD', params: {} }],
      sources: [share('TIKTOK', 1, 100)],
    });
    expect(parsed.notices[0]?.code).toBe('GUEST_NEW_CODE');
    expect(parsed.sources[0]?.key).toBe('TIKTOK');
  });

  it('refuses a cash chart whose bars have a unit the page cannot label', () => {
    expect(cashAnalyticsSchema.safeParse({ ...cash, unit: 'MINUTE' }).success).toBe(false);
    expect(cashAnalyticsSchema.parse({ ...cash, unit: 'HOUR' }).unit).toBe('HOUR');
  });

  it('tells a range the backend refuses from any other failure, since only the other kind is worth retrying', () => {
    const http = (code: string) => new ApiRequestError({ kind: 'http', message: 'refused', status: 400, code });
    expect(isAnalyticsRangeError(http('REPORTING_ANALYTICS_RANGE_TOO_LONG'))).toBe(true);
    expect(isAnalyticsRangeError(http('REPORTING_ANALYTICS_RANGE_ORDER'))).toBe(true);
    expect(isAnalyticsRangeError(http('REPORTING_ANALYTICS_RANGE_FUTURE'))).toBe(true);
    expect(isAnalyticsRangeError(http('REPORTING_PMS_MODE_EXTERNAL'))).toBe(false);
    expect(isAnalyticsRangeError(new ApiRequestError({ kind: 'network', message: 'offline' }))).toBe(false);
    expect(isAnalyticsRangeError(new Error('boom'))).toBe(false);
  });

  it('asks each analytics endpoint of the hotel with the range as UTC instants and caches each range apart', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        const path = new URL(String(url)).pathname;
        urls.push(String(url));
        return Response.json(path.endsWith('/guests') ? guests : path.endsWith('/cash') ? cash : demand);
      },
    });
    const cache = new QueryClient();
    const deps = { client, sessionScope: 's', accommodationId: 'hotel/1' };
    const zone = 'Asia/Ho_Chi_Minh';
    const day = { startDate: '2026-09-25', startTime: '00:00', endDate: '2026-09-25', endTime: '23:59' };
    const evening = { ...day, startTime: '18:00', endDate: '2026-09-26', endTime: '06:00' };
    await cache.fetchQuery(guestAnalyticsQueryOptions(deps, day, zone));
    await cache.fetchQuery(cashAnalyticsQueryOptions(deps, evening, zone));
    await cache.fetchQuery(demandAnalyticsQueryOptions(deps, evening, zone));
    await cache.fetchQuery(guestAnalyticsQueryOptions(deps, day, zone));
    // The demand tab reads whole dates, so a range that differs only in its times is the same question.
    await cache.fetchQuery(
      demandAnalyticsQueryOptions(deps, { ...evening, startTime: '09:00', endTime: '12:00' }, zone),
    );
    expect(urls).toEqual([
      'https://api.test/api/reporting/accommodations/hotel%2F1/analytics/guests?from=2026-09-24T17%3A00%3A00.000Z&to=2026-09-25T16%3A59%3A00.000Z',
      'https://api.test/api/reporting/accommodations/hotel%2F1/analytics/cash?from=2026-09-25T11%3A00%3A00.000Z&to=2026-09-25T23%3A00%3A00.000Z',
      'https://api.test/api/reporting/accommodations/hotel%2F1/analytics/demand?from=2026-09-24T17%3A00%3A00.000Z&to=2026-09-26T16%3A59%3A00.000Z',
    ]);
    cache.clear();
  });
});

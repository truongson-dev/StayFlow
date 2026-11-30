import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { quoteQueryOptions } from '../api/pricing-query';
import { hasMixedSeasons, pricedDateRuns, roomQuoteSchema } from './pricing.schema';

describe('stay quote', () => {
  it('posts the stay and parses the priced rooms', async () => {
    let request: { url: string; method?: string; body?: unknown } = { url: '' };
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (url, init) => {
        request = { url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) };
        return Response.json({
          rooms: [
            {
              roomTypeId: 'rt-1',
              ratePlan: 'DAY',
              nights: 2,
              hours: 0,
              baseAmount: 500000,
              seasonPct: 10,
              roomTotal: 1100000,
              dates: [
                { date: '2026-09-25', seasonPct: 10, amount: 550000 },
                { date: '2026-09-26', seasonPct: 10, amount: 550000 },
              ],
            },
          ],
          nights: 2,
          hours: 0,
          subtotal: 1100000,
          discount: 100000,
          total: 1000000,
          vatPercent: 8,
          vat: 80000,
          totalWithVat: 1080000,
          voucherCode: 'SALE10',
        });
      },
    });
    const quote = await new QueryClient().fetchQuery(
      quoteQueryOptions(client, 'scope', 'acc-1', {
        checkIn: '2026-09-25T14:00:00+07:00',
        checkOut: '2026-09-27T12:00:00+07:00',
        rooms: [{ roomTypeId: 'rt-1', ratePlan: 'DAY' }],
        voucherCode: ' SALE10 ',
      }),
    );
    expect(quote.total).toBe(1000000);
    expect(quote.rooms[0]?.dates.map((date) => date.amount)).toEqual([550000, 550000]);
    expect(quote.totalWithVat).toBe(1080000);
    expect(request).toEqual({
      url: 'https://api.example/api/pricing/accommodations/acc-1/quotes',
      method: 'POST',
      body: {
        checkIn: '2026-09-25T14:00:00+07:00',
        checkOut: '2026-09-27T12:00:00+07:00',
        rooms: [{ roomTypeId: 'rt-1', ratePlan: 'DAY' }],
        voucherCode: 'SALE10',
      },
    });
  });

  it('groups the nights of a room into runs of one season and amount', () => {
    const night = (date: string, seasonPct: number, amount: number) => ({ date, seasonPct, amount });
    const room = roomQuoteSchema.parse({
      roomTypeId: 'superior',
      ratePlan: 'DAY',
      nights: 4,
      hours: 0,
      baseAmount: 1800000,
      seasonPct: 13,
      roomTotal: 2025000,
      dates: [
        night('2026-10-13', 0, 450000),
        night('2026-10-14', 0, 450000),
        night('2026-10-15', 50, 675000),
        night('2026-10-16', 0, 450000),
      ],
    });
    expect(hasMixedSeasons(room)).toBe(true);
    expect(pricedDateRuns(room.dates)).toEqual([
      { from: '2026-10-13', to: '2026-10-14', nights: 2, seasonPct: 0, amount: 450000 },
      { from: '2026-10-15', to: '2026-10-15', nights: 1, seasonPct: 50, amount: 675000 },
      { from: '2026-10-16', to: '2026-10-16', nights: 1, seasonPct: 0, amount: 450000 },
    ]);
    // A month boundary is still consecutive; a gap starts a new run.
    expect(pricedDateRuns([night('2026-10-31', 0, 1), night('2026-11-01', 0, 1), night('2026-11-03', 0, 1)])).toEqual([
      { from: '2026-10-31', to: '2026-11-01', nights: 2, seasonPct: 0, amount: 1 },
      { from: '2026-11-03', to: '2026-11-03', nights: 1, seasonPct: 0, amount: 1 },
    ]);
    expect(hasMixedSeasons({ ...room, dates: room.dates.slice(0, 2) })).toBe(false);
    expect(roomQuoteSchema.safeParse({ ...room, dates: [night('15/10/2026', 0, 1)] }).success).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { checkinOptionsQueryOptions, checkinOptionsSchema } from './checkin-options';

const options = {
  accommodationName: 'Hotel',
  today: '2026-10-12',
  maxCheckInDate: '2026-10-19',
  asksGroupPayment: true,
  roomTypes: [{ id: 'family', name: 'Family', maxAdult: 4, maxChildren: 2, availableCount: 3 }],
};
describe('public date-scoped room availability', () => {
  it('sends both civil dates without credentials and separates hotel/date query cache entries', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(options), { headers: { 'Content-Type': 'application/json' } }));
    const client = createHttpClient({
      baseUrl: 'https://hotel.test',
      fetcher,
      getHeaders: () => ({ Authorization: 'Bearer expired' }),
    });
    const dates = { checkInDate: '2026-10-12', checkOutDate: '2026-10-15' };
    const query = checkinOptionsQueryOptions(client, 'hotel/one', dates);
    const cache = new QueryClient();
    expect(await cache.fetchQuery(query)).toEqual(options);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe(
      'https://hotel.test/api/guest/public/accommodations/hotel%2Fone/checkin-groups/options?checkInDate=2026-10-12&checkOutDate=2026-10-15',
    );
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
    expect(init.cache).toBe('no-store');
    expect(query.queryKey).not.toEqual(checkinOptionsQueryOptions(client, 'hotel/one').queryKey);
    expect(query.queryKey).not.toEqual(checkinOptionsQueryOptions(client, 'other-hotel', dates).queryKey);
    expect(query.queryKey).not.toEqual(
      checkinOptionsQueryOptions(client, 'hotel/one', { ...dates, checkOutDate: '2026-10-16' }).queryKey,
    );
    cache.clear();
  });
  it('reads older catalogs and unavailable external inventory without fabricating stock, rejecting invalid counts', () => {
    for (const availableCount of [undefined, null, 0, 4]) {
      expect(
        checkinOptionsSchema.parse({ ...options, roomTypes: [{ ...options.roomTypes[0], availableCount }] })
          .roomTypes[0]?.availableCount,
      ).toBe(availableCount);
    }
    for (const availableCount of [-1, 1.5, '3']) {
      expect(
        checkinOptionsSchema.safeParse({ ...options, roomTypes: [{ ...options.roomTypes[0], availableCount }] })
          .success,
      ).toBe(false);
    }
  });
});

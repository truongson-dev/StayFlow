import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { reservationByCodeQueryOptions, reservationKeys, reservationQueryOptions, reservationSchema } from '../index';

describe('reservation reads', () => {
  it('preserves precise backend Instants and rejects malformed responses', () => {
    const dto = { id: 'stay', code: 'AB12CD34', roomId: 'room', expiresAt: '2026-09-09T01:02:03.123456789Z' };
    expect(reservationSchema.parse(dto)).toEqual(dto);
    expect(reservationSchema.safeParse({ ...dto, expiresAt: 'tomorrow' }).success).toBe(false);
    expect(reservationSchema.safeParse({ id: 'stay', expiresAt: dto.expiresAt }).success).toBe(false);
  });

  it('resolves a normalized display code to the internal identity without mixing cache keys', async () => {
    const urls: string[] = [];
    const dto = { id: 'internal-stay-id', code: 'AB12CD34', roomId: 'room', expiresAt: '2026-09-09T00:00:00Z' };
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input) => {
        urls.push(String(input));
        return Response.json(dto);
      },
    });
    const cache = new QueryClient();
    const options = reservationByCodeQueryOptions(client, 's1', 'hotel/a', ' ab12cd34 ');
    expect(await cache.fetchQuery(options)).toEqual(dto);
    expect(urls).toEqual(['https://example.test/api/booking/accommodations/hotel%2Fa/reservations/by-code/AB12CD34']);
    expect(options.queryKey).toEqual(reservationKeys.byCode('s1', 'hotel/a', 'AB12CD34'));
    expect(cache.getQueryData(reservationKeys.detail('s1', 'hotel/a', 'AB12CD34'))).toBeUndefined();
    expect(cache.getQueryData(reservationKeys.byCode('s2', 'hotel/a', 'AB12CD34'))).toBeUndefined();
    expect(cache.getQueryData(reservationKeys.byCode('s1', 'hotel/b', 'AB12CD34'))).toBeUndefined();
    expect(reservationSchema.safeParse({ ...dto, code: dto.id }).success).toBe(false);
    cache.clear();
  });

  it('isolates accommodation and session caches and encodes resource IDs', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input) => {
        urls.push(String(input));
        return Response.json({ id: 'stay/1', code: 'AB12CD34', roomId: 'room', expiresAt: '2026-09-09T00:00:00Z' });
      },
    });
    const cache = new QueryClient();
    await cache.fetchQuery(reservationQueryOptions(client, 's1', 'hotel/a', 'stay/1'));
    expect(urls).toEqual(['https://example.test/api/booking/accommodations/hotel%2Fa/reservations/stay%2F1']);
    expect(cache.getQueryData(reservationKeys.detail('s2', 'hotel/a', 'stay/1'))).toBeUndefined();
    expect(cache.getQueryData(reservationKeys.detail('s1', 'hotel/b', 'stay/1'))).toBeUndefined();
    cache.clear();
  });
});

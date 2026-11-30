import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import {
  reservationKeys,
  reservationOperationalContextQueryOptions,
  reservationOperationalContextSchema,
} from '../index';

describe('reception operational context', () => {
  it('reads minimal operational facts without requesting Property, people or money', async () => {
    const requests: { url: string; cache: RequestCache | undefined }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), cache: init?.cache });
        return Response.json({ nativePms: true, timeZone: 'Asia/Ho_Chi_Minh', arrivalRoomStatuses: ['READY'] });
      },
    });
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    expect(await queries.fetchQuery(reservationOperationalContextQueryOptions(client, 's', 'hotel/a'))).toEqual({
      nativePms: true,
      timeZone: 'Asia/Ho_Chi_Minh',
      arrivalRoomStatuses: ['READY'],
    });
    expect(requests).toEqual([
      { url: 'https://api.test/api/booking/accommodations/hotel%2Fa/reservations/context', cache: 'no-store' },
    ]);
    queries.clear();
  });

  it('keeps explicit external mode distinct from missing or invalid metadata', () => {
    const external = reservationOperationalContextSchema.parse({
      nativePms: false,
      timeZone: 'Europe/Paris',
      arrivalRoomStatuses: ['READY', 'OCCUPIED'],
    });
    expect(external.nativePms).toBe(false);
    expect(external.arrivalRoomStatuses).toEqual(['READY', 'OCCUPIED']);
    expect(reservationOperationalContextSchema.parse({ ...external, arrivalRatePlans: [] }).arrivalRatePlans).toEqual(
      [],
    );
    // An older server sends neither arrival list; the context still parses so the walk-in keeps working.
    expect(reservationOperationalContextSchema.parse({ nativePms: true, timeZone: 'UTC' })).toEqual({
      nativePms: true,
      timeZone: 'UTC',
    });
    for (const invalid of [
      { timeZone: 'UTC' },
      { nativePms: null, timeZone: 'UTC' },
      { nativePms: true },
      { nativePms: true, timeZone: '' },
      { nativePms: true, timeZone: 'UTC', arrivalRoomStatuses: ['DIRTY'] },
      { nativePms: true, timeZone: 'UTC', arrivalRatePlans: [''] },
    ])
      expect(reservationOperationalContextSchema.safeParse(invalid).success).toBe(false);
  });

  it('isolates session and hotel context while allowing hotel invalidation', () => {
    const client = createHttpClient({ baseUrl: 'https://api.test' });
    const options = reservationOperationalContextQueryOptions(client, 's', 'hotel');
    expect(options.queryKey).toEqual([...reservationKeys.scope('s', 'hotel'), 'context']);
    expect(options.staleTime).toBe(0);
    expect(reservationOperationalContextQueryOptions(client, 'other', 'hotel').queryKey).not.toEqual(options.queryKey);
    expect(reservationOperationalContextQueryOptions(client, 's', 'other').queryKey).not.toEqual(options.queryKey);
  });

  it('rejects an unavailable context without inventing a fallback mode', async () => {
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({}, { status: 403 }),
    });
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const options = reservationOperationalContextQueryOptions(client, 's', 'hotel');
    await expect(queries.fetchQuery(options)).rejects.toThrow();
    expect(queries.getQueryData(options.queryKey)).toBeUndefined();
    queries.clear();
  });
});

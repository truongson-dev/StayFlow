import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { managedReservationsInput } from './managed-reservation-api';
import {
  managedReservationCollectionQueryOptions,
  managedReservationSnapshotQueryOptions,
  reservationCheckoutPreviewQueryOptions,
  reservationCheckoutQueryOptions,
  reservationCheckoutChatQueryOptions,
  reservationKeys,
} from '../index';
const row = (id: string) => ({
  id,
  bookingId: null,
  code: 'AB12CD34',
  status: 'IN_HOUSE',
  roomId: 'r1',
  roomCode: '101',
  roomTypeId: 'type',
  roomTypeName: 'Standard',
  ratePlan: 'DAY',
  checkIn: '2026-10-21T04:00:00Z',
  checkOut: '2026-10-22T05:00:00Z',
  checkedOutAt: null,
  overdue: false,
  occupants: [],
  price: null,
});
const cache = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
describe('native reservation reads', () => {
  it('reads all pages in bounded batches and publishes one deduplicated snapshot', async () => {
    const offsets: number[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        const query = new URL(String(url)).searchParams;
        offsets.push(Number(query.get('offset')));
        expect(query.get('limit')).toBe('500');
        expect(query.get('checkoutPending')).toBe('true');
        return Response.json({
          items: offsets.length === 1 ? [row('a')] : [row('a'), row('b')],
          offset: offsets.at(-1),
          limit: 500,
          hasNext: offsets.length === 1,
          timeZone: 'Asia/Ho_Chi_Minh',
        });
      },
    });
    const queries = cache();
    const result = await queries.fetchQuery(
      managedReservationSnapshotQueryOptions(client, 's', 'hotel/a', { checkoutPending: true }),
    );
    expect(result.items.map((stay) => stay.id)).toEqual(['a', 'b']);
    expect(offsets).toEqual([0, 500]);
    expect(result.timeZone).toBe('Asia/Ho_Chi_Minh');
    queries.clear();
  });
  it('keeps default, history, pending, tenant and session query keys isolated', () => {
    const client = createHttpClient({ baseUrl: 'https://api.test' });
    const a = managedReservationCollectionQueryOptions(client, 's', 'hotel');
    expect(a.queryKey).toEqual(
      managedReservationCollectionQueryOptions(client, 's', 'hotel', {
        inHouse: true,
        checkoutPending: false,
      }).queryKey,
    );
    for (const other of [
      managedReservationCollectionQueryOptions(client, 's2', 'hotel'),
      managedReservationCollectionQueryOptions(client, 's', 'other'),
      managedReservationCollectionQueryOptions(client, 's', 'hotel', { inHouse: false }),
      managedReservationCollectionQueryOptions(client, 's', 'hotel', { checkoutPending: true }),
    ])
      expect(other.queryKey).not.toEqual(a.queryKey);
    expect(() => managedReservationsInput({ limit: 501 })).toThrow();
  });
  it('keeps partial failed pages out of the query cache', async () => {
    let calls = 0;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () =>
        ++calls === 1
          ? Response.json({ items: [row('a')], offset: 0, limit: 500, hasNext: true })
          : Response.json({}, { status: 500 }),
    });
    const queries = cache();
    const options = managedReservationCollectionQueryOptions(client, 's', 'hotel');
    await expect(queries.fetchQuery(options)).rejects.toThrow();
    expect(queries.getQueryData(options.queryKey)).toBeUndefined();
    queries.clear();
  });
  it('honors cancellation before publishing a tenant snapshot or requesting another page', async () => {
    const queries = cache();
    let calls = 0;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => {
        calls++;
        void queries.cancelQueries({ queryKey: reservationKeys.managedLists('s', 'hotel') });
        return Response.json({ items: [row('a')], offset: 0, limit: 500, hasNext: true });
      },
    });
    const options = managedReservationCollectionQueryOptions(client, 's', 'hotel');
    await expect(queries.fetchQuery(options)).rejects.toThrow();
    expect(calls).toBe(1);
    expect(queries.getQueryData(options.queryKey)).toBeUndefined();
    queries.clear();
  });
  it('maps a missing checkout or chat response to null', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        urls.push(String(url));
        return new Response(null, { status: 204 });
      },
    });
    const queries = cache();
    expect(await queries.fetchQuery(reservationCheckoutQueryOptions(client, 's', 'hotel/a', 'stay/a'))).toBeNull();
    expect(await queries.fetchQuery(reservationCheckoutChatQueryOptions(client, 's', 'hotel/a', 'stay/a'))).toBeNull();
    expect(urls).toEqual([
      'https://api.test/api/booking/accommodations/hotel%2Fa/reservations/stay%2Fa/checkout',
      'https://api.test/api/booking/accommodations/hotel%2Fa/reservations/stay%2Fa/checkout-chat',
    ]);
    queries.clear();
  });
  it('reads the nights a stay left on past its check-out owes in the checkout preview', async () => {
    const preview = {
      reservationId: 'stay',
      state: 'REVIEW_REQUIRED',
      folioId: 'folio',
      balance: 500000,
      settlementReservationId: null,
      inspectionTaskId: null,
      inspectionRequired: false,
      inspectionCompletedAt: null,
      reviewNote: null,
      reviewedAt: null,
      reviewVersion: 0,
      policyCode: null,
      policyParams: {},
      triggerSource: null,
      mustSettle: true,
    };
    const overdue = {
      scheduledCheckOut: '2026-10-26T05:00:00Z',
      departureAt: '2026-10-28T08:00:00Z',
      lateMinutes: 180,
      lateAmount: null,
      nights: [{ date: '2026-10-26', amount: null }],
    };
    let body: object = { ...preview, overdue };
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher: async () => Response.json(body) });
    const queries = cache();
    const read = () => queries.fetchQuery(reservationCheckoutPreviewQueryOptions(client, 's', 'hotel', 'stay'));
    expect((await read()).overdue).toEqual(overdue);
    body = { ...preview, overdue: null };
    expect((await read()).overdue).toBeNull();
    body = { ...preview, overdue: { ...overdue, nights: [] } };
    await expect(read()).rejects.toThrow();
    queries.clear();
  });
  it('keeps authoritative time zone for an empty hotel and leaves older servers explicitly unknown', async () => {
    const queries = cache();
    let metadata = true;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () =>
        Response.json({
          items: [],
          offset: 0,
          limit: 500,
          hasNext: false,
          ...(metadata ? { timeZone: 'Europe/Paris', nativePms: true } : {}),
        }),
    });
    expect(await queries.fetchQuery(managedReservationSnapshotQueryOptions(client, 's', 'hotel'))).toEqual({
      items: [],
      timeZone: 'Europe/Paris',
      nativePms: true,
    });
    metadata = false;
    expect(await queries.fetchQuery(managedReservationSnapshotQueryOptions(client, 's', 'older'))).toEqual({
      items: [],
      timeZone: null,
      nativePms: null,
    });
    queries.clear();
  });
  it('preserves explicit external mode and rejects a mode change between pages', async () => {
    const queries = cache();
    let pages = 0;
    let paginated = false;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () =>
        Response.json({
          items: paginated ? [row(String(pages))] : [],
          offset: pages++ * 500,
          limit: 500,
          hasNext: paginated && pages === 1,
          timeZone: 'Europe/Paris',
          nativePms: pages > 1,
        }),
    });
    expect(await queries.fetchQuery(managedReservationSnapshotQueryOptions(client, 's', 'external'))).toEqual({
      items: [],
      timeZone: 'Europe/Paris',
      nativePms: false,
    });
    paginated = true;
    pages = 0;
    const changed = managedReservationSnapshotQueryOptions(client, 's', 'changing');
    await expect(queries.fetchQuery(changed)).rejects.toThrow('Accommodation PMS mode changed while loading');
    expect(queries.getQueryData(changed.queryKey)).toBeUndefined();
    queries.clear();
  });
});

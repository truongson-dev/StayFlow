import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  bookingDetailSchema,
  bookingPageSchema,
  checkInResultSchema,
  checkoutStateSchema,
  tapeChartSchema,
  unassignedRoomListSchema,
} from './booking.schema';
import { sortBookingsByCheckIn } from './booking-desk';
import {
  bookingCollectionQueryOptions,
  bookingKeys,
  bookingListQueryOptions,
  tapeChartQueryOptions,
  unassignedRoomsQueryOptions,
} from '../api/booking-query';

const room = {
  id: 'br-1',
  roomTypeId: 'rt-1',
  roomId: 'room-101',
  roomCode: '101',
  ratePlan: 'DAY',
  baseAmount: 500000,
  roomTotal: 1000000,
  status: 'PENDING',
  reservationId: null,
  checkedInAt: null,
  checkedOutAt: null,
  occupants: [{ id: 'o-1', guestId: 'g-1', fullName: 'Nguyễn An', ageGroup: 'ADULT', isPrimary: true, erased: false }],
};
const bookingDetail = {
  id: 'b-1',
  accommodationId: 'acc-1',
  code: 'BK000123',
  status: 'CONFIRMED',
  source: 'DIRECT',
  booker: { guestId: 'g-1', fullName: 'Nguyễn An', erased: false },
  checkIn: '2026-09-25T14:00:00+07:00',
  checkOut: '2026-09-27T05:00:00Z',
  voucherCode: null,
  holdExpiresAt: null,
  note: null,
  cancelReason: null,
  confirmedAt: '2026-09-24T03:00:00Z',
  checkedInAt: null,
  checkedOutAt: null,
  cancelledAt: null,
  noShowAt: null,
  createdBy: { type: 'STAFF', id: 's-1' },
  version: 2,
  createdAt: '2026-09-24T03:00:00Z',
  updatedAt: '2026-09-24T03:00:00Z',
  roomsTotal: 1000000,
  rooms: [room],
  folio: { folioId: 'f-1', status: 'OPEN', total: 1000000, vat: 0, paid: 0, balance: 1000000 },
};
const summary = {
  id: 'b-1',
  code: 'BK000123',
  status: 'CONFIRMED',
  source: 'DIRECT',
  bookerGuestId: 'g-1',
  bookerName: 'Nguyễn An',
  checkIn: '2026-09-25T07:00:00Z',
  checkOut: '2026-09-27T05:00:00Z',
  holdExpiresAt: null,
  roomCount: 1,
  roomsTotal: 1000000,
  voucherCode: null,
  version: 2,
  createdAt: '2026-09-24T03:00:00Z',
};
const segment = {
  bookingId: 'b-1',
  bookingRoomId: 'br-1',
  code: 'BK000123',
  guestName: 'Nguyễn An',
  roomTypeId: 'rt-1',
  checkIn: '2026-09-25T07:00:00Z',
  checkOut: '2026-09-27T05:00:00Z',
  status: 'CONFIRMED',
  roomStatus: 'PENDING',
};

describe('booking responses', () => {
  it('parses backend-shaped bookings, pages and tape charts', () => {
    expect(bookingDetailSchema.parse(bookingDetail).rooms[0]?.occupants[0]?.isPrimary).toBe(true);
    expect(bookingPageSchema.parse({ items: [summary], page: 0, size: 20, hasNext: false }).items).toHaveLength(1);
    // The first room check-in fixes how the group pays; a booking without it was never locked.
    expect(bookingDetailSchema.parse(bookingDetail).folioLockedAt).toBeUndefined();
    expect(bookingDetailSchema.parse({ ...bookingDetail, folioLockedAt: '2026-11-01T07:00:00Z' }).folioLockedAt).toBe(
      '2026-11-01T07:00:00Z',
    );
    // A caller without billing.folio.read gets the booking without its money (backend decision I9).
    const unpriced = bookingDetailSchema.parse({
      ...bookingDetail,
      roomsTotal: null,
      folio: null,
      rooms: bookingDetail.rooms.map((row) => ({ ...row, baseAmount: null, roomTotal: null })),
    });
    expect([unpriced.roomsTotal, unpriced.rooms[0]?.roomTotal, unpriced.rooms[0]?.baseAmount]).toEqual([
      null,
      null,
      null,
    ]);
    expect(
      bookingPageSchema.parse({ items: [{ ...summary, roomsTotal: null }], page: 0, size: 1, hasNext: false }).items[0]
        ?.roomsTotal,
    ).toBeNull();
    const chart = tapeChartSchema.parse({
      from: '2026-09-25',
      to: '2026-10-08',
      rooms: [
        {
          roomId: 'room-101',
          roomCode: '101',
          roomTypeId: 'rt-1',
          statusCode: 'READY',
          isActive: true,
          businessStates: ['ARRIVING'],
          segments: [segment],
        },
      ],
      unassigned: [],
    });
    expect(chart.rooms[0]?.segments[0]?.roomStatus).toBe('PENDING');
    expect(tapeChartSchema.safeParse({ ...chart, unassigned: [{ ...segment, status: 'LOST' }] }).success).toBe(false);
    // C01: whose name a bar carries; a server before it sends none.
    const named = (guestNameSource: string) =>
      tapeChartSchema.safeParse({ ...chart, unassigned: [{ ...segment, guestNameSource }] });
    expect(named('ANONYMISED').data?.unassigned[0]?.guestNameSource).toBe('ANONYMISED');
    expect(named('GUESSED').success).toBe(false);
    expect(chart.rooms[0]?.segments[0]?.guestNameSource).toBeUndefined();
  });

  it('parses the unassigned room list and reads it from its own route, refreshed with every booking change', async () => {
    const waiting = { ...segment, roomStatus: 'PENDING', status: 'CHECKED_IN', guestNameSource: 'BOOKER' };
    expect(unassignedRoomListSchema.parse({ total: 3, items: [waiting] }).items[0]).toMatchObject({
      status: 'CHECKED_IN',
      roomStatus: 'PENDING',
    });
    expect(unassignedRoomListSchema.safeParse({ total: -1, items: [] }).success).toBe(false);
    expect(unassignedRoomListSchema.safeParse({ total: 1, items: [{ ...waiting, status: 'LOST' }] }).success).toBe(
      false,
    );
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json({ total: 1, items: [waiting] });
      },
    });
    const queryClient = new QueryClient();
    const options = unassignedRoomsQueryOptions(client, 'scope', 'acc 1');
    expect((await queryClient.fetchQuery(options)).total).toBe(1);
    expect(urls).toEqual(['https://api.example/api/booking/accommodations/acc%201/unassigned-rooms']);
    // Under the hotel's booking key, so every booking mutation that refreshes `bookingKeys.all` refreshes it too.
    expect(options.queryKey.slice(0, 3)).toEqual(bookingKeys.all('scope', 'acc 1'));
    await queryClient.invalidateQueries({ queryKey: bookingKeys.all('scope', 'acc 1') });
    expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  });

  it('parses the contract check-in and checkout shapes', () => {
    const result = checkInResultSchema.parse({
      booking: { ...bookingDetail, status: 'CHECKED_IN' },
      guestCredential: {
        accessToken: 'token',
        expiresAt: '2026-09-27T05:00:00Z',
        guestUrl: 'https://guest.example/s',
        reservationId: 'stay',
      },
    });
    expect(result.booking.status).toBe('CHECKED_IN');
    const state = checkoutStateSchema.parse({
      bookingId: 'b-1',
      bookingStatus: 'CHECKED_IN',
      checkout: {
        id: 'c-1',
        triggerSource: 'RECEPTION',
        initiatedAt: '2026-09-27T04:00:00Z',
        initiatedBy: 's-1',
        inspectionRequired: true,
        inspectionTaskIds: ['t-1'],
        inspectionCompletedAt: null,
        chargesRecordedAt: null,
        chargesRecordedBy: null,
        invoicePrintedAt: null,
        invoicePrintedBy: null,
        keyReturnedAt: null,
        keyReturnedBy: null,
        finalizedAt: null,
        finalizedBy: null,
      },
      lateSurcharge: { tier: 'HALF_DAY', amount: 250000, autoApplyToFolio: false },
      folio: { folioId: 'f-1', status: 'OPEN', total: 1000000, vat: 0, paid: 0, balance: 1000000 },
      settled: false,
    });
    expect(state.checkout?.inspectionTaskIds).toEqual(['t-1']);
    // A desk without billing.folio.read learns only that a surcharge applies and whether the folio is settled (I9).
    const unpriced = checkoutStateSchema.parse({
      bookingId: 'b-1',
      bookingStatus: 'CHECKED_IN',
      checkout: null,
      lateSurcharge: {
        tier: 'HALF_DAY',
        amount: null,
        autoApplyToFolio: false,
        rooms: [{ bookingRoomId: 'br-1', roomCode: '101', tier: 'HALF_DAY', amount: null }],
      },
      folio: null,
      settled: true,
    });
    expect([unpriced.lateSurcharge?.amount, unpriced.folio, unpriced.settled]).toEqual([null, null, true]);
    expect(unpriced.lateSurcharge?.rooms?.[0]).toEqual({
      bookingRoomId: 'br-1',
      roomCode: '101',
      tier: 'HALF_DAY',
      amount: null,
    });
    expect(
      checkoutStateSchema.parse({ bookingId: 'b-1', bookingStatus: 'CHECKED_IN', checkout: null }).checkout,
    ).toBeNull();
  });
});

describe('booking reads', () => {
  it('loads every board page, deduplicates changing rows and participates in list invalidation', async () => {
    const pages: number[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (url) => {
        const params = new URL(String(url)).searchParams;
        expect(params.get('source')).toBe('DIRECT');
        expect(params.get('size')).toBe('100');
        const page = Number(params.get('page'));
        pages.push(page);
        return Response.json({
          items: (page === 0 ? ['a', 'b'] : ['b', 'c']).map((id) => ({ ...summary, id, version: page + 1 })),
          page,
          size: 100,
          hasNext: page === 0,
        });
      },
    });
    const cache = new QueryClient();
    const options = bookingCollectionQueryOptions(client, 'actor', 'hotel', {
      source: 'DIRECT',
      from: '2026-09-25',
      to: '2026-09-27',
    });
    const rows = await cache.fetchQuery(options);
    expect(rows.map((row) => [row.id, row.version])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 2],
    ]);
    expect(pages).toEqual([0, 1]);
    await cache.invalidateQueries({ queryKey: ['booking', 'actor', 'hotel', 'list'] });
    expect(cache.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
    expect(bookingCollectionQueryOptions(client, 'other', 'hotel', {}).queryKey).not.toEqual(options.queryKey);
    cache.clear();
  });

  it('cancels a board read without fetching the remaining pages', async () => {
    const cache = new QueryClient();
    const requests: number[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (url) => {
        requests.push(Number(new URL(String(url)).searchParams.get('page')));
        void cache.cancelQueries({ queryKey: ['booking', 'actor', 'hotel', 'list'] });
        return Response.json({ items: [summary], page: 0, size: 100, hasNext: true });
      },
    });
    await expect(cache.fetchQuery(bookingCollectionQueryOptions(client, 'actor', 'hotel', {}))).rejects.toThrow();
    expect(requests).toEqual([0]);
    cache.clear();
  });
  it('sends list filters and tape-chart dates as query parameters', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json(
          String(url).includes('tape-chart')
            ? { from: '2026-09-25', to: '2026-09-25', rooms: [], unassigned: [] }
            : { items: [], page: 0, size: 20, hasNext: false },
        );
      },
    });
    const queryClient = new QueryClient();
    await queryClient.fetchQuery(
      bookingListQueryOptions(client, 'scope', 'acc 1', { status: 'CHECKED_IN', q: '  ', page: 0, size: 20 }),
    );
    await queryClient.fetchQuery(tapeChartQueryOptions(client, 'scope', 'acc 1', '2026-09-25', '2026-09-25'));
    const capped = bookingListQueryOptions(client, 'scope', 'h/1', {
      guestId: 'g-1',
      q: '  ',
      roomTypeId: '',
      page: 0,
      size: 500,
    });
    expect(capped.queryKey.slice(0, 3)).toEqual(['booking', 'scope', 'h/1']);
    await queryClient.fetchQuery(capped);
    await queryClient.fetchQuery(
      bookingListQueryOptions(client, 'scope', 'acc 1', { q: 'NGUYEN VAN A', roomTypeId: 'rt-1', page: 0, size: 5 }),
    );
    expect(urls).toEqual([
      'https://api.example/api/booking/accommodations/acc%201/bookings?status=CHECKED_IN&page=0&size=20',
      'https://api.example/api/booking/accommodations/acc%201/tape-chart?from=2026-09-25&to=2026-09-25',
      'https://api.example/api/booking/accommodations/h%2F1/bookings?guestId=g-1&page=0&size=100',
      'https://api.example/api/booking/accommodations/acc%201/bookings?q=NGUYEN+VAN+A&roomTypeId=rt-1&page=0&size=5',
    ]);
  });
});

describe('arrival order', () => {
  it('puts earlier scheduled days and times first regardless of creation order', () => {
    const bookings = [
      { id: 'newest', checkIn: '2026-10-24T14:00:00+07:00' },
      { id: 'later-today', checkIn: '2026-10-23T16:00:00+07:00' },
      { id: 'earlier-today', checkIn: '2026-10-23T14:00:00+07:00' },
      { id: 'already-due', checkIn: '2026-10-22T14:00:00+07:00' },
    ];
    expect(sortBookingsByCheckIn(bookings).map(({ id }) => id)).toEqual([
      'already-due',
      'earlier-today',
      'later-today',
      'newest',
    ]);
    expect(bookings.map(({ id }) => id)).toEqual(['newest', 'later-today', 'earlier-today', 'already-due']);
  });

  it('compares instants across offsets and preserves server order for equal times', () => {
    const bookings = [
      { id: 'utc', checkIn: '2026-10-23T08:00:00Z' },
      { id: 'local', checkIn: '2026-10-23T15:00:00+07:00' },
      { id: 'earlier', checkIn: '2026-10-23T14:00:00+07:00' },
    ];
    expect(sortBookingsByCheckIn(bookings).map(({ id }) => id)).toEqual(['earlier', 'utc', 'local']);
    expect(sortBookingsByCheckIn([])).toEqual([]);
  });
});

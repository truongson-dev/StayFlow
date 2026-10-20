import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { bookingKeys } from '@repo/entities/booking';
import { createBookingInputSchema, createBookingMutationOptions } from './index';

const detail = {
  id: 'b-1',
  accommodationId: 'acc-1',
  code: 'BK000123',
  status: 'CONFIRMED',
  source: 'DIRECT',
  booker: { guestId: 'g-1', fullName: 'An', erased: false },
  checkIn: '2026-09-25T07:00:00Z',
  checkOut: '2026-09-27T05:00:00Z',
  voucherCode: null,
  holdExpiresAt: null,
  note: null,
  cancelReason: null,
  confirmedAt: null,
  checkedInAt: null,
  checkedOutAt: null,
  cancelledAt: null,
  noShowAt: null,
  createdBy: { type: 'STAFF', id: 's-1' },
  version: 1,
  createdAt: '2026-09-24T03:00:00Z',
  updatedAt: '2026-09-24T03:00:00Z',
  roomsTotal: 1000000,
  rooms: [],
  folio: null,
};
function harness(body: unknown) {
  const cache = new QueryClient();
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), init });
      return Response.json(body, { status: 201 });
    },
  });
  const deps = { client, queryClient: cache, sessionScope: 's', accommodationId: 'acc-1' };
  return { cache, requests, deps };
}

describe('create booking', () => {
  it('sends a booker known only by name, as an OTA booking arrives without a phone', async () => {
    const { cache, requests, deps } = harness(detail);
    await new MutationObserver(cache, createBookingMutationOptions(deps)).mutate({
      booker: { fullName: 'NGUYEN VAN A' },
      checkIn: '2026-09-25T14:00:00+07:00',
      checkOut: '2026-09-27T12:00:00+07:00',
      rooms: [{ roomTypeId: 'rt-1' }],
      idempotencyKey: 'name-only',
    });
    expect(JSON.parse(String(requests[0]?.init?.body)).booker).toEqual({ fullName: 'NGUYEN VAN A' });
  });

  it.each(['', '   '])('rejects a blank phone the form should have left out: %j', (phone) => {
    const input = {
      booker: { fullName: 'Khách đặt', phone },
      checkIn: '2026-09-25T14:00:00+07:00',
      checkOut: '2026-09-27T12:00:00+07:00',
      rooms: [{ roomTypeId: 'rt-1' }],
    };
    expect(createBookingInputSchema.safeParse(input).success).toBe(false);
    expect(createBookingInputSchema.safeParse({ ...input, booker: { fullName: ' ' } }).success).toBe(false);
  });

  it('requires exactly one named intended guest for an on-behalf booking', () => {
    const input = {
      bookerGuestId: 'g-1',
      checkIn: '2026-09-25T14:00:00+07:00',
      checkOut: '2026-09-27T12:00:00+07:00',
      rooms: [{ roomTypeId: 'rt-1' }],
      bookingForOther: true,
    };
    expect(createBookingInputSchema.safeParse(input).success).toBe(false);
    expect(createBookingInputSchema.safeParse({ ...input, stayingGuest: { fullName: 'Guest' } }).success).toBe(true);
    expect(createBookingInputSchema.safeParse({ ...input, stayingGuest: { fullName: '  ' } }).success).toBe(false);
    expect(createBookingInputSchema.safeParse({ ...input, stayingGuestId: 'g-2' }).success).toBe(true);
    expect(
      createBookingInputSchema.safeParse({
        ...input,
        stayingGuest: { fullName: 'Guest', phone: '0903333344' },
      }).success,
    ).toBe(true);
    expect(
      createBookingInputSchema.safeParse({
        ...input,
        stayingGuestId: 'g-2',
        stayingGuest: { fullName: 'Guest', phone: '0903333344' },
      }).success,
    ).toBe(false);
    expect(
      createBookingInputSchema.safeParse({ ...input, bookingForOther: false, stayingGuestId: 'g-2' }).success,
    ).toBe(false);
  });

  it('posts the booker, stay and rooms and refreshes the booking desk', async () => {
    const { cache, requests, deps } = harness({ ...detail, status: 'HOLD' });
    const list = bookingKeys.list('s', 'acc-1', { page: 0 });
    const chart = [...bookingKeys.tapeCharts('s', 'acc-1'), '2026-09-25', '2026-10-01'];
    for (const key of [list, chart]) cache.setQueryData(key, {});
    const booking = await new MutationObserver(cache, createBookingMutationOptions(deps)).mutate({
      booker: { fullName: ' Trần Bình ', phone: '0900' },
      checkIn: '2026-09-25T14:00:00+07:00',
      checkOut: '2026-09-27T12:00:00+07:00',
      rooms: [{ roomTypeId: 'rt-1', roomId: 'room-101', ratePlan: 'DAY' }],
      voucherCode: 'SALE10',
      status: 'HOLD',
      idempotencyKey: 'desk-intent',
    });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings');
    expect(requests[0]?.init?.method).toBe('POST');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      booker: { fullName: 'Trần Bình', phone: '0900' },
      checkIn: '2026-09-25T14:00:00+07:00',
      checkOut: '2026-09-27T12:00:00+07:00',
      rooms: [{ roomTypeId: 'rt-1', roomId: 'room-101', ratePlan: 'DAY' }],
      voucherCode: 'SALE10',
      status: 'HOLD',
    });
    expect(booking.status).toBe('HOLD');
    expect(cache.getQueryData(bookingKeys.detail('s', 'acc-1', 'b-1'))).toEqual(booking);
    expect(cache.getQueryState(list)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(chart)?.isInvalidated).toBe(true);
  });

  it('rejects a stay that ends before it starts without a request', async () => {
    const { cache, requests, deps } = harness(detail);
    await expect(
      new MutationObserver(cache, createBookingMutationOptions(deps)).mutate({
        bookerGuestId: 'g-1',
        checkIn: '2026-09-27T12:00:00+07:00',
        checkOut: '2026-09-25T14:00:00+07:00',
        rooms: [{ roomTypeId: 'rt-1' }],
        idempotencyKey: 'backwards',
      }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
});

it('carries a stable retry key in the header without adding it to the booking body', async () => {
  const { cache, requests, deps } = harness(detail);
  const observer = new MutationObserver(cache, createBookingMutationOptions(deps));
  const input = {
    bookerGuestId: 'g-1',
    checkIn: '2026-09-25T07:00:00Z',
    checkOut: '2026-09-27T05:00:00Z',
    rooms: [{ roomTypeId: 'rt-1' }],
    idempotencyKey: 'creation-intent',
  };
  await observer.mutate(input);
  await observer.mutate(input);
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    expect(new Headers(request.init?.headers).get('Idempotency-Key')).toBe('creation-intent');
    expect(JSON.parse(request.init?.body as string)).not.toHaveProperty('idempotencyKey');
  }
});

it('refuses to send a booking without a retry key', async () => {
  const { cache, requests, deps } = harness(detail);
  await expect(
    new MutationObserver(cache, createBookingMutationOptions(deps)).mutate({
      bookerGuestId: 'g-1',
      checkIn: '2026-09-25T07:00:00Z',
      checkOut: '2026-09-27T05:00:00Z',
      rooms: [{ roomTypeId: 'rt-1' }],
      idempotencyKey: '',
    }),
  ).rejects.toThrow();
  expect(requests).toHaveLength(0);
});

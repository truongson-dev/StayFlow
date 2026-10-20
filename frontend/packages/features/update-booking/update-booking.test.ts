import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { bookingDetailSchema, bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import {
  removeBookingRoomInput,
  updateBookingMutationOptions,
  previewBookingUpdateMutationOptions,
  updateBookingInputSchema,
} from './index';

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

describe('update booking', () => {
  it('identifies the refused date order without using the generic custom issue code', () => {
    const result = updateBookingInputSchema.safeParse({
      bookingId: 'b-1',
      version: 0,
      checkIn: detail.checkIn,
      checkOut: detail.checkIn,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ['checkOut'],
        code: 'custom',
        params: { reason: 'CHECK_OUT_MUST_BE_AFTER_CHECK_IN' },
      }),
    );
  });

  it('patches with the version, keeps null clears and refreshes the folio', async () => {
    const { cache, requests, deps } = harness({ ...detail, version: 2 });
    const folio = folioKeys.detail('s', 'acc-1', 'b-1');
    cache.setQueryData(folio, {});
    await new MutationObserver(cache, updateBookingMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      version: 1,
      checkOut: '2026-09-28T12:00:00+07:00',
      note: null,
      voucherCode: null,
    });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1');
    expect(requests[0]?.init?.method).toBe('PATCH');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      version: 1,
      checkOut: '2026-09-28T12:00:00+07:00',
      note: null,
      voucherCode: null,
    });
    expect(cache.getQueryState(folio)?.isInvalidated).toBe(true);
    expect((cache.getQueryData(bookingKeys.detail('s', 'acc-1', 'b-1')) as { version: number }).version).toBe(2);
  });

  it('removes one pending room by listing every other live row unchanged', () => {
    const room = {
      roomTypeId: 'type-a',
      roomCode: null,
      ratePlan: 'DAY',
      baseAmount: null,
      roomTotal: null,
      reservationId: null,
      checkedInAt: null,
      checkedOutAt: null,
      occupants: [],
    };
    const booking = bookingDetailSchema.parse({
      ...detail,
      status: 'CHECKED_IN',
      version: 7,
      rooms: [
        { ...room, id: 'r-in', roomId: 'room-101', status: 'IN_HOUSE' },
        { ...room, id: 'r-out', roomId: 'room-102', status: 'CHECKED_OUT', ratePlan: 'HOUR' },
        { ...room, id: 'r-wait', roomId: null, status: 'PENDING' },
        { ...room, id: 'r-drop', roomId: 'room-103', status: 'PENDING' },
        { ...room, id: 'r-gone', roomId: 'room-104', status: 'CANCELLED' },
        { ...room, id: 'r-absent', roomId: 'room-105', status: 'NO_SHOW' },
      ],
    });
    expect(removeBookingRoomInput(booking, 'r-drop')).toEqual({
      bookingId: 'b-1',
      version: 7,
      rooms: [
        { bookingRoomId: 'r-in', roomTypeId: 'type-a', roomId: 'room-101', ratePlan: 'DAY' },
        { bookingRoomId: 'r-out', roomTypeId: 'type-a', roomId: 'room-102', ratePlan: 'HOUR' },
        { bookingRoomId: 'r-wait', roomTypeId: 'type-a', ratePlan: 'DAY' },
      ],
    });
  });
});

describe('preview booking update', () => {
  it.each([
    { currentTotal: 2000000, proposedTotal: 1500000, paid: 2000000, balance: -500000 },
    { currentTotal: 2000000, proposedTotal: 3000000, paid: 2000000, balance: 1000000 },
  ])('preserves server financial figures and does not change caches: $balance', async (figures) => {
    const quote = { ...figures, version: 1, vat: 100000, confirmationToken: 'opaque-confirmation' };
    const { cache, requests, deps } = harness(quote);
    const key = bookingKeys.detail('s', 'acc-1', 'b-1');
    const folio = folioKeys.detail('s', 'acc-1', 'b-1');
    cache.setQueryData(key, detail);
    cache.setQueryData(folio, { total: 2000000 });
    const result = await new MutationObserver(cache, previewBookingUpdateMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      version: 1,
      confirmationToken: 'old-preview',
      rooms: [{ bookingRoomId: 'br-1', roomTypeId: 'type-new' }],
    });
    expect(result).toEqual(quote);
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/preview-update');
    expect(requests[0]?.init?.method).toBe('POST');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      version: 1,
      rooms: [{ bookingRoomId: 'br-1', roomTypeId: 'type-new' }],
    });
    expect(cache.getQueryData(key)).toEqual(detail);
    expect(cache.getQueryState(folio)?.isInvalidated).toBe(false);
  });

  it('sends contact references and reviewed confirmation only to booking API', async () => {
    const { cache, requests, deps } = harness({ ...detail, version: 2 });
    await new MutationObserver(cache, updateBookingMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      version: 1,
      bookerGuestId: 'booker-existing',
      bookingForOther: true,
      stayingGuestId: 'guest-existing',
      confirmationToken: 'reviewed-price',
    });
    expect(requests).toHaveLength(1);
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      version: 1,
      bookerGuestId: 'booker-existing',
      bookingForOther: true,
      stayingGuestId: 'guest-existing',
      confirmationToken: 'reviewed-price',
    });
  });

  it.each([
    { booker: { fullName: 'Guest', phone: '' } },
    { stayingGuest: { fullName: ' ' } },
    { bookerGuestId: 'g', booker: { fullName: 'Guest', phone: '0900000000' } },
    { stayingGuestId: 'g', stayingGuest: { fullName: 'Guest', phone: '0900000000' } },
    { bookingForOther: false, stayingGuestId: 'g' },
  ])('rejects ambiguous or incomplete contact changes: %j', (input) => {
    expect(updateBookingInputSchema.safeParse({ bookingId: 'b', version: 1, ...input }).success).toBe(false);
  });

  it('preserves omitted legacy contacts and accepts self-booking transition', () => {
    expect(updateBookingInputSchema.parse({ bookingId: 'b', version: 1, note: 'Changed' })).not.toHaveProperty(
      'bookingForOther',
    );
    expect(updateBookingInputSchema.safeParse({ bookingId: 'b', version: 1, bookingForOther: false }).success).toBe(
      true,
    );
  });

  it('accepts contacts known only by name', () => {
    const input = { bookingId: 'b', version: 1, booker: { fullName: 'NGUYEN VAN A' } };
    expect(updateBookingInputSchema.safeParse(input).success).toBe(true);
    expect(
      updateBookingInputSchema.safeParse({ ...input, bookingForOther: true, stayingGuest: { fullName: 'Guest' } })
        .success,
    ).toBe(true);
  });
});

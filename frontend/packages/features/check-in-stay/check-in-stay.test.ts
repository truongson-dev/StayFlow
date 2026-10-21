import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { guestKeys } from '@repo/entities/guest';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { reservationKeys } from '@repo/entities/reservation';
import {
  checkInStayInputSchema,
  checkInStayMutationOptions,
  emptyPerson,
  manualOccupant,
  toCheckInPerson,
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

describe('check in a stay', () => {
  it('posts people from a group and typed data to the contract path and refreshes rooms and stays', async () => {
    const credential = {
      accessToken: 'token',
      expiresAt: '2026-09-27T05:00:00Z',
      guestUrl: 'https://guest.test/s',
      reservationId: 'stay',
    };
    const { cache, requests, deps } = harness({
      booking: { ...detail, status: 'CHECKED_IN' },
      guestCredential: credential,
    });
    const rooms = propertyKeys.roomLists('s', 'acc-1');
    const stays = reservationKeys.roomStays('s', 'acc-1');
    const declaration = guestKeys.checkinGroup('s', 'acc-1', 'AB12CD');
    for (const key of [rooms, stays, declaration]) cache.setQueryData(key, {});
    const result = await new MutationObserver(cache, checkInStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      bookingRoomId: 'br-1',
      roomId: 'room-101',
      checkinGroupCode: 'AB12CD',
      people: [
        { identityId: 'i-1' },
        { fullName: 'Bé Na', dateOfBirth: '2020-01-01', address: '12 Lý Thường Kiệt', ageGroup: 'CHILD' },
      ],
    });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/rooms/br-1/check-in');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      roomId: 'room-101',
      checkinGroupCode: 'AB12CD',
      people: [
        { identityId: 'i-1' },
        { fullName: 'Bé Na', dateOfBirth: '2020-01-01', address: '12 Lý Thường Kiệt', ageGroup: 'CHILD' },
      ],
    });
    expect(cache.getQueryState(declaration)?.isInvalidated).toBe(true);
    expect(result.guestCredential.guestUrl).toBe('https://guest.test/s');
    expect(cache.getQueryState(rooms)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(stays)?.isInvalidated).toBe(true);
    expect((cache.getQueryData(bookingKeys.detail('s', 'acc-1', 'b-1')) as { status: string }).status).toBe(
      'CHECKED_IN',
    );
  });

  it('checks the guests typed at the desk into the booking room without a declaration code', async () => {
    const { cache, requests, deps } = harness({
      booking: { ...detail, status: 'CHECKED_IN' },
      guestCredential: {
        accessToken: 'token',
        expiresAt: '2026-09-27T05:00:00Z',
        guestUrl: 'https://guest.test/s',
        reservationId: 'stay',
      },
    });
    const guest = {
      ...emptyPerson(),
      fullName: ' Nguyễn Minh Anh ',
      dateOfBirth: '1990-04-02',
      gender: 'female' as const,
      nationality: 'vn',
      documentType: 'cccd' as const,
      documentNumber: '079 090 001 234',
      address: ' 12 Lý Thường Kiệt ',
      stayPurpose: 'leisure' as const,
    };
    await new MutationObserver(cache, checkInStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      bookingRoomId: 'br-1',
      people: [toCheckInPerson(manualOccupant('p1', guest, '2026-10-29'))],
    });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/rooms/br-1/check-in');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      people: [
        {
          fullName: 'Nguyễn Minh Anh',
          dateOfBirth: '1990-04-02',
          ageGroup: 'ADULT',
          address: '12 Lý Thường Kiệt',
          stayPurpose: 'leisure',
          gender: 'female',
          nationality: 'VN',
          documentNumber: '079090001234',
          documentType: 'cccd',
        },
      ],
    });
    cache.clear();
  });

  it("sends the desk's way of paying and refreshes the group's folios", async () => {
    const { cache, requests, deps } = harness({
      booking: { ...detail, status: 'CHECKED_IN' },
      guestCredential: {
        accessToken: 'token',
        expiresAt: '2026-09-27T05:00:00Z',
        guestUrl: 'https://guest.test/s',
        reservationId: 'stay',
      },
    });
    const folios = folioKeys.booking('s', 'acc-1', 'b-1');
    cache.setQueryData(folios, {});
    await new MutationObserver(cache, checkInStayMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      bookingRoomId: 'br-1',
      people: [{ identityId: 'i-1' }],
      paymentMode: 'SHARED_STAY',
    });
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      people: [{ identityId: 'i-1' }],
      paymentMode: 'SHARED_STAY',
    });
    expect(cache.getQueryState(folios)?.isInvalidated).toBe(true);
    expect(
      checkInStayInputSchema.safeParse({
        bookingId: 'b-1',
        bookingRoomId: 'br-1',
        people: [{ identityId: 'i-1' }],
        paymentMode: 'MIXED',
      }).success,
    ).toBe(false);
  });

  it('requires the birth date and address of a guest typed at the desk, as the backend does', () => {
    const base = { bookingId: 'b-1', bookingRoomId: 'br-1' };
    const typed = {
      fullName: 'An',
      dateOfBirth: '1990-04-02',
      address: '12 Lý Thường Kiệt',
      ageGroup: 'ADULT' as const,
    };
    const withoutBirth = { fullName: 'An', address: typed.address, ageGroup: 'ADULT' as const };
    const withoutAddress = { fullName: 'An', dateOfBirth: typed.dateOfBirth, ageGroup: 'ADULT' as const };
    expect(checkInStayInputSchema.safeParse({ ...base, people: [typed] }).success).toBe(true);
    expect(checkInStayInputSchema.safeParse({ ...base, people: [withoutBirth] }).success).toBe(false);
    expect(checkInStayInputSchema.safeParse({ ...base, people: [withoutAddress] }).success).toBe(false);
    expect(checkInStayInputSchema.safeParse({ ...base, people: [{ ...typed, address: 'ab' }] }).success).toBe(false);
  });
});

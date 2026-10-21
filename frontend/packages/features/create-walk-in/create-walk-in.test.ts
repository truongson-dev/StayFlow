import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { bookingKeys } from '@repo/entities/booking';
import { propertyKeys } from '@repo/entities/property';
import { createWalkInMutationOptions, receiveWalkInInputSchema } from './index';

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

describe('create walk-in', () => {
  it('posts the rooms and check-out and refreshes bookings and rooms', async () => {
    const { cache, requests, deps } = harness({ ...detail, source: 'WALKIN' });
    const rooms = propertyKeys.roomLists('s', 'acc-1');
    const list = bookingKeys.list('s', 'acc-1', {});
    for (const key of [rooms, list]) cache.setQueryData(key, {});
    await new MutationObserver(cache, createWalkInMutationOptions(deps)).mutate({
      bookerGuestId: 'g-1',
      checkOut: '2026-09-26T12:00:00+07:00',
      rooms: [{ roomId: 'room-101' }],
    });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/walk-in');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      bookerGuestId: 'g-1',
      checkOut: '2026-09-26T12:00:00+07:00',
      rooms: [{ roomId: 'room-101' }],
    });
    expect(cache.getQueryState(rooms)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(list)?.isInvalidated).toBe(true);
  });

  it('sells the rate plan the desk picks and nothing else (CI-06)', async () => {
    const { requests, deps } = harness({ ...detail, source: 'WALKIN' });
    await new MutationObserver(deps.queryClient, createWalkInMutationOptions(deps)).mutate({
      bookerGuestId: 'g-1',
      checkOut: '2026-09-25T17:00:00+07:00',
      rooms: [{ roomId: 'room-101' }],
      ratePlan: 'HOUR',
    });
    expect(JSON.parse(String(requests[0]?.init?.body))).toMatchObject({ ratePlan: 'HOUR' });
    const reception = {
      bookerGuestId: 'g-1',
      checkOut: '2026-09-26T11:00:00+07:00',
      checkinGroupCode: 'G1',
      rooms: [{ roomId: 'room-101', people: [{ identityId: 'i-1' }] }],
    };
    expect(receiveWalkInInputSchema.parse({ ...reception, ratePlan: 'OVERNIGHT' }).ratePlan).toBe('OVERNIGHT');
    expect(receiveWalkInInputSchema.safeParse({ ...reception, ratePlan: 'WEEK' }).success).toBe(false);
  });

  it('keeps the declared person the booker is so the server opens one profile', () => {
    const reception = {
      booker: { fullName: 'An' },
      checkOut: '2026-09-27T05:00:00Z',
      checkinGroupCode: 'G1',
      rooms: [{ roomId: 'room-101', people: [{ identityId: 'i-1' }] }],
    };
    expect(receiveWalkInInputSchema.parse({ ...reception, bookerIdentityId: 'i-1' }).bookerIdentityId).toBe('i-1');
    expect(receiveWalkInInputSchema.safeParse({ ...reception, bookerIdentityId: '' }).success).toBe(false);
  });
});

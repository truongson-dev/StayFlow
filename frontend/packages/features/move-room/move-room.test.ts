import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { moveRoomMutationOptions } from './index';

const detail = {
  id: 'b-1',
  accommodationId: 'acc-1',
  code: 'BK26-0001',
  status: 'CHECKED_IN',
  source: 'DIRECT',
  booker: { guestId: 'g-1', fullName: 'An', erased: false },
  checkIn: '2026-09-25T07:00:00Z',
  checkOut: '2026-09-27T05:00:00Z',
  voucherCode: null,
  holdExpiresAt: null,
  note: null,
  cancelReason: null,
  confirmedAt: null,
  checkedInAt: '2026-09-25T07:00:00Z',
  checkedOutAt: null,
  cancelledAt: null,
  noShowAt: null,
  createdBy: { type: 'STAFF', id: 's-1' },
  version: 3,
  createdAt: '2026-09-24T03:00:00Z',
  updatedAt: '2026-09-26T03:00:00Z',
  roomsTotal: 1300000,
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
      return Response.json(body, { status: 200 });
    },
  });
  const deps = { client, queryClient: cache, sessionScope: 's', accommodationId: 'acc-1' };
  return { cache, requests, deps };
}

describe('move an in-house room', () => {
  it('posts the room, the trimmed reason and the re-rate, refreshing rooms and the folio', async () => {
    const { cache, requests, deps } = harness(detail);
    const folio = folioKeys.detail('s', 'acc-1', 'b-1');
    const rooms = propertyKeys.roomLists('s', 'acc-1');
    for (const key of [folio, rooms]) cache.setQueryData(key, {});
    await new MutationObserver(cache, moveRoomMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      bookingRoomId: 'br-1',
      roomId: 'r105',
      reason: ' Nâng hạng ',
      rerate: true,
    });
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/rooms/br-1/move');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ roomId: 'r105', reason: 'Nâng hạng', rerate: true });
    expect(cache.getQueryState(folio)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(rooms)?.isInvalidated).toBe(true);
  });

  it('keeps the folio when the rate is kept', async () => {
    const { cache, deps } = harness(detail);
    const folio = folioKeys.detail('s', 'acc-1', 'b-1');
    cache.setQueryData(folio, {});
    await new MutationObserver(cache, moveRoomMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      bookingRoomId: 'br-1',
      roomId: 'r102',
      reason: 'Hỏng điều hòa',
    });
    expect(cache.getQueryState(folio)?.isInvalidated).toBe(false);
  });

  it('needs a reason before calling the backend', async () => {
    const { cache, requests, deps } = harness(detail);
    await expect(
      new MutationObserver(cache, moveRoomMutationOptions(deps)).mutate({
        bookingId: 'b-1',
        bookingRoomId: 'br-1',
        roomId: 'r102',
        reason: ' ',
      }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
});

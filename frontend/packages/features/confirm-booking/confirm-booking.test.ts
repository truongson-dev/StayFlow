import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { bookingKeys } from '@repo/entities/booking';
import { confirmBookingMutationOptions } from './index';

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

describe('confirm booking', () => {
  it('posts without a body and refreshes the desk', async () => {
    const { cache, requests, deps } = harness(detail);
    const list = bookingKeys.list('s', 'acc-1', {});
    cache.setQueryData(list, {});
    await new MutationObserver(cache, confirmBookingMutationOptions(deps)).mutate('b-1');
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/acc-1/bookings/b-1/confirm');
    expect(requests[0]?.init?.method).toBe('POST');
    expect(requests[0]?.init?.body).toBeUndefined();
    expect(cache.getQueryState(list)?.isInvalidated).toBe(true);
  });
});

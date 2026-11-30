import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { extendReservationMutationOptions, extendReservationInputSchema } from './index';
const dto = {
  id: 'stay/a',
  bookingId: null,
  code: 'AB12CD34',
  status: 'IN_HOUSE',
  roomId: 'r2',
  roomCode: '102',
  roomTypeId: 'type',
  roomTypeName: 'Standard',
  ratePlan: 'DAY',
  checkIn: '2026-10-21T04:00:00Z',
  checkOut: '2026-10-23T05:00:00Z',
  checkedOutAt: null,
  overdue: false,
  occupants: [],
  price: null,
};
describe('extend-reservation', () => {
  it('posts the canonical stay action and invalidates only the selected hotel', async () => {
    const requests: { url: string; body: unknown }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return Response.json(dto);
      },
    });
    const queryClient = new QueryClient();
    queryClient.setQueryData(['reservation', 's', 'other', 'management', 'stay/a'], dto);
    const options = extendReservationMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel/a',
    });
    const input = { reservationId: 'stay/a', checkOut: '2026-10-23T05:00:00Z' };
    expect(options.retry).toBe(false);
    expect((await new MutationObserver(queryClient, options).mutate(input)).id).toBe('stay/a');
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/hotel%2Fa/reservations/stay%2Fa/extend');
    expect(requests[0]?.body).not.toHaveProperty('reservationId');
    expect(queryClient.getQueryState(['reservation', 's', 'other', 'management', 'stay/a'])?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('rejects an invented booking target', () => {
    expect(
      extendReservationInputSchema.safeParse({
        ...{ reservationId: 'stay/a', checkOut: '2026-10-23T05:00:00Z' },
        bookingId: 'fake',
      }).success,
    ).toBe(false);
  });
});

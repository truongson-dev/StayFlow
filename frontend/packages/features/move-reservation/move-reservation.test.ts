import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { canRerateReservationMove, moveReservationMutationOptions, moveReservationInputSchema } from './index';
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
describe('move-reservation', () => {
  it('offers native rerating only for a changed type with captured nightly prices', () => {
    const captured = {
      roomTypeId: 'old',
      ratePlan: 'DAY' as const,
      price: {
        baseAmount: 100,
        roomTotal: 100,
        nights: [{ date: '2026-10-21', amount: 100, roomId: null, roomTypeId: null }],
      },
    };
    expect(canRerateReservationMove({ roomTypeId: 'new' }, captured)).toBe(true);
    expect(canRerateReservationMove({ roomTypeId: 'old' }, captured)).toBe(false);
    expect(canRerateReservationMove(undefined, captured)).toBe(false);
    expect(canRerateReservationMove({ roomTypeId: 'new' }, { ...captured, ratePlan: 'HOUR' })).toBe(false);
    expect(canRerateReservationMove({ roomTypeId: 'new' }, { ...captured, price: null })).toBe(false);
    expect(
      canRerateReservationMove({ roomTypeId: 'new' }, { ...captured, price: { ...captured.price, nights: [] } }),
    ).toBe(false);
    expect(canRerateReservationMove({ roomTypeId: 'new' }, { ...captured, ratePlan: 'OVERNIGHT' })).toBe(true);
  });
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
    const options = moveReservationMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel/a',
    });
    const input = { reservationId: 'stay/a', roomId: 'r2', reason: 'Guest request', rerate: false };
    expect(options.retry).toBe(false);
    expect((await new MutationObserver(queryClient, options).mutate(input)).id).toBe('stay/a');
    expect(requests[0]?.url).toBe('https://api.test/api/booking/accommodations/hotel%2Fa/reservations/stay%2Fa/move');
    expect(requests[0]?.body).not.toHaveProperty('reservationId');
    expect(queryClient.getQueryState(['reservation', 's', 'other', 'management', 'stay/a'])?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('rejects an invented booking target', () => {
    expect(
      moveReservationInputSchema.safeParse({
        ...{ reservationId: 'stay/a', roomId: 'r2', reason: 'Guest request', rerate: false },
        bookingId: 'fake',
      }).success,
    ).toBe(false);
  });
});

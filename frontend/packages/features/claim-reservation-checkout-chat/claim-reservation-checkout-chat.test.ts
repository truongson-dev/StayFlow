import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { reservationKeys } from '@repo/entities/reservation';
import { claimReservationCheckoutChatMutationOptions } from './index';
describe('claiming native stay checkout chat', () => {
  it('claims explicitly without booking identifiers and refreshes checkout progress', async () => {
    const chat = { channelId: 'channel', receptionist: { id: 'staff', name: 'Reception' }, readOnly: false };
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        expect(String(url)).toBe(
          'https://api.test/api/booking/accommodations/hotel%2Fa/reservations/stay%2Fa/checkout-chat/claim',
        );
        expect(init?.body).toBeUndefined();
        return Response.json(chat);
      },
    });
    const queryClient = new QueryClient();
    const options = claimReservationCheckoutChatMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel/a',
      reservationId: 'stay/a',
    });
    expect(options.retry).toBe(false);
    expect(await new MutationObserver(queryClient, options).mutate()).toEqual(chat);
    expect(queryClient.getQueryData(reservationKeys.checkoutChat('s', 'hotel/a', 'stay/a'))).toEqual(chat);
    queryClient.clear();
  });
  it('preserves a competing receptionist claim as an error and never fabricates chat data', async () => {
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({ code: 'BOOKING_CHECKOUT_CHAT_CLAIMED' }, { status: 409 }),
    });
    const queryClient = new QueryClient();
    const options = claimReservationCheckoutChatMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel',
      reservationId: 'stay',
    });
    await expect(new MutationObserver(queryClient, options).mutate()).rejects.toThrow();
    expect(queryClient.getQueryData(reservationKeys.checkoutChat('s', 'hotel', 'stay'))).toBeUndefined();
    queryClient.clear();
  });
});

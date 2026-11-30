import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { checkoutChatKeys, checkoutChatQueryOptions } from '@repo/entities/booking';
import { claimCheckoutChatMutationOptions } from './index';

const receipt = {
  channelId: '00000000-0000-4000-8000-000000000001',
  receptionist: { id: '00000000-0000-4000-8000-000000000002', name: 'Lễ tân' },
  readOnly: false,
};
function setup(fetcher: typeof fetch) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = createHttpClient({ baseUrl: 'https://example.test', fetcher });
  return {
    client,
    queryClient,
    sessionScope: 'staff-session',
    accommodationId: 'hotel',
    bookingId: 'booking',
    bookingRoomId: 'room',
  };
}
describe('claim checkout conversation', () => {
  it('claims the precise room without a request body and stores the authoritative owner', async () => {
    const requests: { url: string; method?: string; body: unknown }[] = [];
    const scope = setup(async (url, init) => {
      requests.push({ url: String(url), method: init?.method, body: init?.body });
      return Response.json(receipt);
    });
    await new MutationObserver(scope.queryClient, claimCheckoutChatMutationOptions(scope)).mutate();
    expect(requests).toEqual([
      {
        url: 'https://example.test/api/booking/accommodations/hotel/bookings/booking/rooms/room/checkout-chat/claim',
        method: 'POST',
        body: undefined,
      },
    ]);
    expect(scope.queryClient.getQueryData(checkoutChatKeys.status(scope))).toEqual(receipt);
    scope.queryClient.clear();
  });
  it('does not overwrite ownership on conflict and marks the room status stale', async () => {
    const scope = setup(async () => Response.json({ code: 'BOOKING_CHECKOUT_CHAT_CLAIMED' }, { status: 409 }));
    scope.queryClient.setQueryData(checkoutChatKeys.status(scope), receipt);
    await expect(
      new MutationObserver(scope.queryClient, claimCheckoutChatMutationOptions(scope)).mutate(),
    ).rejects.toBeDefined();
    expect(scope.queryClient.getQueryData(checkoutChatKeys.status(scope))).toEqual(receipt);
    expect(scope.queryClient.getQueryState(checkoutChatKeys.status(scope))?.isInvalidated).toBe(true);
    scope.queryClient.clear();
  });
  it('clears the current conversation after server cancellation and isolates rooms and sessions', async () => {
    let current = true;
    const scope = setup(async () => (current ? Response.json(receipt) : new Response(null, { status: 204 })));
    expect(await scope.queryClient.fetchQuery(checkoutChatQueryOptions(scope))).toEqual(receipt);
    current = false;
    expect(await scope.queryClient.fetchQuery(checkoutChatQueryOptions(scope))).toBeNull();
    expect(checkoutChatKeys.status(scope)).not.toEqual(
      checkoutChatKeys.status({ ...scope, bookingRoomId: 'other-room' }),
    );
    expect(checkoutChatKeys.status(scope)).not.toEqual(
      checkoutChatKeys.status({ ...scope, sessionScope: 'other-session' }),
    );
    scope.queryClient.clear();
  });
});

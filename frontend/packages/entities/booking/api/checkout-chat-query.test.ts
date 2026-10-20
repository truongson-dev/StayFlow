import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { checkoutChatQueryOptions, checkoutChatSchema } from './checkout-chat-query';
import { guestCheckoutStatusSchema } from './guest-checkout-query';

const chat = {
  channelId: '00000000-0000-4000-8000-000000000001',
  receptionist: { id: 'dev-receptionist-a', name: 'Lễ tân' },
  readOnly: false,
};

describe('checkout chat staff identity', () => {
  it('loads a backend conversation whose receptionist has an opaque staff ID', async () => {
    const queryClient = new QueryClient();
    const client = createHttpClient({ baseUrl: 'https://example.test', fetcher: async () => Response.json(chat) });
    try {
      expect(
        await queryClient.fetchQuery(
          checkoutChatQueryOptions({
            client,
            sessionScope: 'session',
            accommodationId: 'hotel',
            bookingId: 'booking',
            bookingRoomId: 'room',
          }),
        ),
      ).toEqual(chat);
    } finally {
      queryClient.clear();
    }
  });
  it('accepts the same identity in the guest checkout projection', () => {
    expect(
      guestCheckoutStatusSchema.parse({ initiatedAt: '2026-10-15T12:00:00Z', triggerSource: 'GUEST', chat }).chat,
    ).toEqual(chat);
  });
  it('still rejects empty staff IDs and malformed channel IDs', () => {
    expect(checkoutChatSchema.safeParse({ ...chat, receptionist: { ...chat.receptionist, id: '' } }).success).toBe(
      false,
    );
    expect(checkoutChatSchema.safeParse({ ...chat, channelId: 'not-a-channel-id' }).success).toBe(false);
  });
});

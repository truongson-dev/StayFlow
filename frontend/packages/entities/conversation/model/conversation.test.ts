import { expect, it } from 'vitest';
import { channelSchema } from './conversation';

const channel = {
  id: 'channel-1',
  accommodationId: 'hotel-1',
  taskId: null,
  name: 'Lễ tân',
  description: null,
  sortOrder: 0,
  active: true,
  voiceOpen: false,
  createdAt: '2026-09-06T12:00:00Z',
  updatedAt: '2026-09-06T12:00:00Z',
};

it('reads the channel message count and newest send time, and still parses older payloads without them', () => {
  expect(channelSchema.parse({ ...channel, messageCount: 2, lastMessageAt: '2026-09-06T12:01:30Z' })).toMatchObject({
    messageCount: 2,
    lastMessageAt: '2026-09-06T12:01:30Z',
  });
  expect(channelSchema.parse({ ...channel, messageCount: 0, lastMessageAt: null })).toMatchObject({
    messageCount: 0,
    lastMessageAt: null,
  });
  expect(channelSchema.parse(channel).messageCount).toBeUndefined();
  expect(channelSchema.safeParse({ ...channel, messageCount: -1 }).success).toBe(false);
  expect(channelSchema.safeParse({ ...channel, lastMessageAt: '2026-09-06' }).success).toBe(false);
});

it('preserves the checkout binding so consumers do not offer internal-channel controls', () => {
  expect(channelSchema.parse({ ...channel, checkoutReservationId: 'stay-1' }).checkoutReservationId).toBe('stay-1');
  expect(channelSchema.parse({ ...channel, checkoutReservationId: null }).checkoutReservationId).toBeNull();
  expect(channelSchema.parse(channel).checkoutReservationId).toBeUndefined();
});

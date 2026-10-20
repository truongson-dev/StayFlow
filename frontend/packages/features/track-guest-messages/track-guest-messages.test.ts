import { describe, expect, it } from 'vitest';
import type { Channel, Message } from '@repo/entities/conversation';
import { createGuestMessageTracker } from './index';
import { guestMessageUpdatesQueryOptions } from './index';
import { QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';

const channel = { id: 'c', taskId: 'task', checkoutReservationId: null } as Channel;
const msg = (id: string, staff = true, time = 2000) =>
  ({
    id,
    createdAt: new Date(time).toISOString(),
    senderStaffId: staff ? 'staff' : null,
    senderReservationId: staff ? null : 'guest',
  }) as Message;

describe('session-local guest incoming messages', () => {
  it('continues empty channel pages and includes checkout outside the task listing', async () => {
    const calls: string[] = [];
    const checkout = { ...channel, id: 'checkout', taskId: null, checkoutReservationId: 'stay' };
    const client = {
      request: async (path: string, _schema: unknown, input: { query?: { afterId?: string } }) => {
        calls.push(`${path}:${input.query?.afterId ?? ''}`);
        const data = path.endsWith('/messages')
          ? []
          : path.endsWith('/checkout')
            ? checkout
            : input.query?.afterId === 'next'
              ? { items: [channel], nextAfterId: null }
              : { items: [], nextAfterId: 'next' };
        return { ok: true, data };
      },
    } as unknown as HttpClient;
    const cache = new QueryClient();
    const result = await cache.fetchQuery(
      guestMessageUpdatesQueryOptions(
        { client, sessionScope: 'session', accommodationId: 'hotel' },
        createGuestMessageTracker(),
        'checkout',
      ),
    );
    expect(result.channels.map((row) => row.id)).toEqual(['c', 'checkout']);
    expect(calls.some((call) => call.endsWith('/channels:next'))).toBe(true);
    expect(calls.some((call) => call.endsWith('/checkout/messages:'))).toBe(true);
    cache.clear();
  });
  it('baselines history, ignores own messages and deduplicates repeated SSE/poll reads', () => {
    const tracker = createGuestMessageTracker();
    tracker.reconcile([{ channel, messages: [msg('old')] }]);
    expect(tracker.snapshot().unread).toEqual([]);
    tracker.reconcile([{ channel, messages: [msg('staff'), msg('own', false)] }]);
    tracker.reconcile([{ channel, messages: [msg('staff'), msg('own', false)] }]);
    expect(tracker.snapshot().unread).toEqual([expect.objectContaining({ count: 1, messageId: 'staff' })]);
    expect(tracker.cursor('c')).toBe('own');
    tracker.acknowledge('c');
    tracker.reconcile([{ channel, messages: [msg('staff')] }]);
    expect(tracker.snapshot().unread).toEqual([]);
  });

  it("counts the hotel's Owner answers like staff answers", () => {
    const tracker = createGuestMessageTracker();
    tracker.reconcile([{ channel, messages: [msg('old')] }]);
    const owner: Message = { ...msg('owner'), senderStaffId: null, senderOwnerId: 'owner' };
    tracker.reconcile([{ channel, messages: [msg('old'), owner] }]);
    expect(tracker.snapshot().unread).toEqual([expect.objectContaining({ count: 1, messageId: 'owner' })]);
  });

  it('notifies first new-channel replies without comparing server time against the device clock', () => {
    const tracker = createGuestMessageTracker();
    tracker.reconcile([]);
    tracker.reconcile([{ channel, messages: [msg('old', true, 500), msg('new')] }]);
    expect(tracker.snapshot().unread[0]?.count).toBe(2);
  });

  it('retains independent task/checkout unread counts and removes revoked channels', () => {
    const tracker = createGuestMessageTracker();
    const checkout = { ...channel, id: 'checkout', taskId: null, checkoutReservationId: 'stay' };
    tracker.reconcile([
      { channel, messages: [] },
      { channel: checkout, messages: [] },
    ]);
    tracker.reconcile([
      { channel, messages: [msg('s')] },
      { channel: checkout, messages: [msg('x')] },
    ]);
    tracker.acknowledge('c');
    expect(tracker.snapshot().unread[0]?.checkoutReservationId).toBe('stay');
    tracker.reconcile([{ channel, messages: [] }]);
    expect(tracker.snapshot().unread).toEqual([]);
    expect(createGuestMessageTracker().snapshot().unread).toEqual([]);
  });
});

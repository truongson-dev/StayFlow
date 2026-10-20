import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError, type EventStreamSubscribeOptions } from '@repo/shared/api';
import { createCheckinHandoffSubscription } from './checkin-handoff';
const handoff = {
  id: 'scan-1',
  accommodationId: 'hotel',
  groupId: 'group-1',
  code: 'AB12CD',
  createdAt: '2026-09-28T10:00:00Z',
};

describe('check-in scan delivery', () => {
  it('accepts only this tenant and valid events, deduplicates delivery, and ignores late events after stop', async () => {
    let options!: EventStreamSubscribeOptions;
    const subscribe = vi.fn(async (_path: string, next: EventStreamSubscribeOptions) => {
      options = next;
      await new Promise<void>((resolve) => next.signal?.addEventListener('abort', () => resolve(), { once: true }));
    });
    const received = vi.fn();
    const subscription = createCheckinHandoffSubscription({
      client: { subscribe },
      accommodationId: 'hotel',
      onHandoff: received,
    });
    const running = subscription.start();
    expect(subscribe.mock.calls[0]?.[0]).toBe('/api/guest/accommodations/hotel/checkin-handoffs/stream');
    for (const value of [
      handoff,
      handoff,
      { ...handoff, id: 'other', accommodationId: 'other' },
      { ...handoff, code: 'bad' },
    ])
      options.onEvent({ event: 'checkin-group', data: JSON.stringify(value) });
    options.onEvent({ event: 'checkin-group', data: 'not-json' });
    expect(received).toHaveBeenCalledExactlyOnceWith(handoff);
    subscription.stop();
    options.onEvent({ event: 'checkin-group', data: JSON.stringify({ ...handoff, id: 'late' }) });
    await running;
    expect(received).toHaveBeenCalledOnce();
  });
  it('stops on lost authorization instead of reconnecting indefinitely', async () => {
    const failure = new ApiRequestError({ kind: 'http', status: 403, message: 'Forbidden' });
    const subscribe = vi.fn().mockRejectedValue(failure);
    const onError = vi.fn();
    await createCheckinHandoffSubscription({
      client: { subscribe },
      accommodationId: 'hotel',
      onHandoff: vi.fn(),
      onError,
    }).start();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(failure);
  });
  it('reconnects after a clean disconnect and can cancel during backoff', async () => {
    vi.useFakeTimers();
    const subscribe = vi.fn().mockResolvedValue(undefined);
    const subscription = createCheckinHandoffSubscription({
      client: { subscribe },
      accommodationId: 'hotel',
      onHandoff: vi.fn(),
    });
    const running = subscription.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(subscribe).toHaveBeenCalledTimes(2);
    subscription.stop();
    await running;
    await vi.advanceTimersByTimeAsync(30000);
    expect(subscribe).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

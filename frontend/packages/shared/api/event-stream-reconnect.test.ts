import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from './http-client';
import { createStreamOwner, reconnectLimit, runReconnectingStream } from './event-stream-reconnect';

const refused = (status: number) => new ApiRequestError({ kind: 'http', message: 'Refused', status });

describe('runReconnectingStream', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function run(
    connect: (attempt: number, healthy: () => void) => Promise<void>,
    options: { reconnects?: number; retryDelayMs?: number } = {},
  ) {
    const controller = new AbortController();
    const events: string[] = [];
    const done = runReconnectingStream({
      signal: controller.signal,
      current: () => !controller.signal.aborted,
      connect,
      reconnects: options.reconnects ?? Infinity,
      retryDelayMs: options.retryDelayMs,
      onAttempt: (attempt) => events.push(`attempt ${attempt}`),
      onError: () => events.push('error'),
      onRetry: () => events.push('retry'),
      onGiveUp: () => events.push('give up'),
    });
    return { controller, events, done };
  }

  it('waits 1s, 2s, 4s... between connections and caps the wait at 30s', async () => {
    const times: number[] = [];
    const { controller, done } = run(async (attempt) => {
      times.push(Date.now());
      if (attempt === 8) controller.abort();
      throw new Error('down');
    });
    await vi.advanceTimersByTimeAsync(300_000);
    await done;
    expect(times.slice(1).map((time, index) => time - times[index]!)).toEqual([
      1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000,
    ]);
  });

  it('starts the backoff over once a connection has been healthy', async () => {
    const times: number[] = [];
    const { controller, done } = run(async (attempt, healthy) => {
      times.push(Date.now());
      if (attempt === 10) controller.abort();
      // A connection that served the app before it ended earns the first wait again, not the next one in the doubling.
      if (attempt === 3 || attempt === 7) healthy();
      throw new Error('down');
    });
    await vi.advanceTimersByTimeAsync(300_000);
    await done;
    expect(times.slice(1).map((time, index) => time - times[index]!)).toEqual([
      1000, 2000, 4000, 1000, 2000, 4000, 8000, 1000, 2000, 4000,
    ]);
  });

  it('gives a healthy connection its reconnect allowance back', async () => {
    const connect = vi.fn(async (attempt: number, healthy: () => void) => {
      if (attempt === 3) healthy();
      throw new Error('down');
    });
    const { events, done } = run(connect, { reconnects: 3 });
    await vi.advanceTimersByTimeAsync(300_000);
    await done;
    expect(connect).toHaveBeenCalledTimes(7);
    expect(events.at(-1)).toBe('give up');
  });

  it('never gives up while its connections keep being healthy', async () => {
    const connect = vi.fn(async (attempt: number, healthy: () => void) => {
      healthy();
      if (attempt === 20) throw refused(401);
    });
    const { events, done } = run(connect, { reconnects: 1 });
    await vi.advanceTimersByTimeAsync(100_000);
    await done;
    expect(connect).toHaveBeenCalledTimes(21);
    expect(events.at(-1)).toBe('give up');
  });

  it('gives up after one healthy connection when no reconnect is allowed', async () => {
    const connect = vi.fn(async (_attempt: number, healthy: () => void) => healthy());
    const { events, done } = run(connect, { reconnects: 0 });
    await done;
    expect(connect).toHaveBeenCalledOnce();
    expect(events).toEqual(['attempt 0', 'retry', 'give up']);
  });

  it('starts from the configured delay', async () => {
    const times: number[] = [];
    const { controller, done } = run(
      async (attempt) => {
        times.push(Date.now());
        if (attempt === 2) controller.abort();
        throw new Error('down');
      },
      { retryDelayMs: 10 },
    );
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(times.slice(1).map((time, index) => time - times[index]!)).toEqual([10, 20]);
  });

  it.each([401, 403, 404])('stops without reconnecting when the stream is refused with %i', async (status) => {
    const connect = vi.fn(async () => {
      throw refused(status);
    });
    const { events, done } = run(connect);
    await done;
    expect(connect).toHaveBeenCalledOnce();
    expect(events).toEqual(['attempt 0', 'error', 'give up']);
  });

  it('reconnects after any other failure and after a clean end', async () => {
    const connect = vi
      .fn<(attempt: number) => Promise<void>>()
      .mockRejectedValueOnce(refused(500))
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);
    const { events, done } = run(connect, { reconnects: 2 });
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(events).toEqual(['attempt 0', 'error', 'retry', 'attempt 1', 'retry', 'attempt 2', 'retry', 'give up']);
  });

  it('gives up once the reconnects are spent', async () => {
    const connect = vi.fn(async () => undefined);
    const { done } = run(connect, { reconnects: 1 });
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('ends at once when stopped during the wait', async () => {
    const connect = vi.fn(async () => undefined);
    const { controller, events, done } = run(connect);
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    await done;
    expect(connect).toHaveBeenCalledOnce();
    expect(events).toEqual(['attempt 0', 'retry']);
  });
});

describe('reconnectLimit', () => {
  it('uses the default when the app sets nothing and clamps what it sets to 0 to 10', () => {
    expect(reconnectLimit(undefined, 5)).toBe(5);
    expect(reconnectLimit(undefined, Infinity)).toBe(Infinity);
    expect(reconnectLimit(3, 5)).toBe(3);
    expect(reconnectLimit(99, 5)).toBe(10);
    expect(reconnectLimit(-2, 5)).toBe(0);
  });
});

describe('createStreamOwner', () => {
  it('lets a new start replace the earlier run, and stop end it', async () => {
    const runs: Array<{ current: () => boolean }> = [];
    const owner = createStreamOwner(async ({ current }) => {
      runs.push({ current });
    });
    await owner.start();
    await owner.start();
    expect(runs.map((item) => item.current())).toEqual([false, true]);
    owner.stop();
    expect(runs[1]!.current()).toBe(false);
  });
});

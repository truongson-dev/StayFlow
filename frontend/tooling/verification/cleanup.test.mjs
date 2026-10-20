import { expect, it, vi } from 'vitest';
import { cleanupAll } from './cleanup.mjs';

it('awaits host cleanup even when browser cleanup rejects', async () => {
  const order = [];
  const failed = new Error('browser closed unexpectedly');
  await expect(
    cleanupAll(
      () => {
        throw failed;
      },
      async () => {
        await Promise.resolve();
        order.push('host stopped');
      },
      () => order.push('gateway closed'),
    ),
  ).rejects.toMatchObject({ errors: [failed] });
  expect(order).toEqual(['host stopped', 'gateway closed']);
});

it('bounds a stalled disposer and still cleans the remaining resources', async () => {
  vi.useFakeTimers();
  try {
    const stop = vi.fn();
    const result = cleanupAll(() => new Promise(() => {}), stop);
    const assertion = expect(result).rejects.toMatchObject({
      errors: [expect.objectContaining({ message: 'Resource cleanup exceeded 10000ms' })],
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

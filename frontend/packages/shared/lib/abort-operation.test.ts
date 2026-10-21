import { afterEach, expect, it, vi } from 'vitest';
import { runAbortable } from './abort-operation';
afterEach(() => vi.useRealTimers());
it('aborts pending operation signal on deadline and clears timer after success', async () => {
  vi.useFakeTimers();
  let received: AbortSignal | undefined;
  const pending = runAbortable(
    (signal) => {
      received = signal;
      return new Promise<void>(() => undefined);
    },
    { timeoutMs: 100 },
  );
  const result = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(100);
  await result;
  expect(received?.aborted).toBe(true);
  await expect(runAbortable(async () => 42, { timeoutMs: 100 })).resolves.toBe(42);
  expect(vi.getTimerCount()).toBe(0);
});
it('pre-aborted operation never starts', async () => {
  const controller = new AbortController();
  controller.abort();
  const operation = vi.fn(async () => 1);
  await expect(runAbortable(operation, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(operation).not.toHaveBeenCalled();
});

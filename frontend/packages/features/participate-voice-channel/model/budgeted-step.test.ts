import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceMediaError } from '@repo/shared/platform';
import { budgetedStep } from './budgeted-step';

afterEach(() => vi.useRealTimers());
const never = () => new Promise<never>(() => undefined);

describe('a join step with a budget', () => {
  it('returns what the step returns when it finishes in time', async () => {
    vi.useFakeTimers();
    const { signal } = new AbortController();
    await expect(budgetedStep(async () => 'ok', { signal, timeoutMs: 3000 })).resolves.toBe('ok');
  });

  it('fails the join with the typed CONNECT_TIMEOUT step when it outlives its budget', async () => {
    vi.useFakeTimers();
    const { signal } = new AbortController();
    const outcome = budgetedStep(never, { signal, timeoutMs: 3000 }).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(3000);
    const error = await outcome;
    expect(error).toBeInstanceOf(VoiceMediaError);
    expect(error).toMatchObject({ failure: 'CONNECT_TIMEOUT' });
    expect((error as Error).cause).toMatchObject({ name: 'AbortError' });
  });

  it('does not run out before its budget', async () => {
    vi.useFakeTimers();
    const { signal } = new AbortController();
    let outcome: unknown = 'pending';
    void budgetedStep(never, { signal, timeoutMs: 3000 }).catch((error: unknown) => (outcome = error));
    await vi.advanceTimersByTimeAsync(2999);
    expect(outcome).toBe('pending');
  });

  it('ends a step that was cancelled as a cancellation, never as a timeout, whatever the budget left', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const outcome = budgetedStep(never, { signal: controller.signal, timeoutMs: 3000 }).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    const error = await outcome;
    expect(error).not.toBeInstanceOf(VoiceMediaError);
    expect(error).toMatchObject({ name: 'AbortError' });
  });

  it('ends a step that starts already cancelled as a cancellation', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await budgetedStep(never, { signal: controller.signal, timeoutMs: 3000 }).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(VoiceMediaError);
    expect(error).toMatchObject({ name: 'AbortError' });
  });

  it('ends a step cancelled at the moment its budget runs out as a cancellation', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const outcome = budgetedStep(never, { signal: controller.signal, timeoutMs: 3000 }).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(2999);
    controller.abort();
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).not.toBeInstanceOf(VoiceMediaError);
  });

  it.each([
    ['a failure the step names', new VoiceMediaError('MICROPHONE_DENIED', 'denied')],
    ['any other failure', new Error('network down')],
  ])('passes %s through unchanged', async (_, failure) => {
    const { signal } = new AbortController();
    await expect(budgetedStep(() => Promise.reject(failure), { signal, timeoutMs: 3000 })).rejects.toBe(failure);
  });
});

import { expect, it, vi } from 'vitest';
import { createScopedOperation } from './scoped-operation';
import { ProofSupersededError } from './proof-workflow';

it.each(['reset', 'scope', 'replace'])(
  'ignores late failures after %s without replaying the command',
  async (change) => {
    let scope = 'session-a';
    let reject!: (error: Error) => void;
    let signal!: AbortSignal;
    const execute = vi.fn(async (_input: string, currentSignal: AbortSignal) => {
      signal = currentSignal;
      return new Promise<string>((_resolve, fail) => {
        reject = fail;
      });
    });
    const operation = createScopedOperation({ getScope: () => scope, execute });
    const pending = operation.execute('first');
    const rejected = expect(pending).rejects.toBeInstanceOf(ProofSupersededError);
    if (change === 'reset') operation.reset();
    else if (change === 'scope') scope = 'session-b';
    else {
      execute.mockResolvedValueOnce('second');
      expect(await operation.execute('second')).toBe('second');
    }
    if (change !== 'scope') expect(signal.aborted).toBe(true);
    reject(new Error('late conflict'));
    await rejected;
    expect(execute).toHaveBeenCalledTimes(change === 'replace' ? 2 : 1);
  },
);

it('returns a current failure without retrying', async () => {
  const error = new Error('current conflict');
  const execute = vi.fn(async () => {
    throw error;
  });
  const operation = createScopedOperation({ getScope: () => 'session-a', execute });
  await expect(operation.execute(undefined)).rejects.toBe(error);
  expect(execute).toHaveBeenCalledOnce();
});

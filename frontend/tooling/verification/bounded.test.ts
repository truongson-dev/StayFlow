import { describe, expect, it } from 'vitest';
import { bounded, boundedProcess, FixtureDeadlineError } from './bounded';

describe('bounded', () => {
  it('passes the result of a call that finishes in time through unchanged', async () => {
    await expect(bounded('fixture probe', 1000, async () => 'answer')).resolves.toBe('answer');
  });

  it('rejects at the deadline naming the call, and aborts the signal it handed out', async () => {
    let seen: AbortSignal | undefined;
    const began = Date.now();
    const outcome = bounded(
      'fixture POST /api/booking/1/check-in',
      100,
      (signal) =>
        new Promise<never>(() => {
          seen = signal;
        }),
    );
    await expect(outcome).rejects.toThrow('fixture POST /api/booking/1/check-in exceeded 0.1s');
    await expect(outcome).rejects.toBeInstanceOf(FixtureDeadlineError);
    expect(Date.now() - began).toBeLessThan(2000);
    expect(seen?.aborted).toBe(true);
  });

  it('rejects at the deadline even when the call ignores its signal and never settles', async () => {
    await expect(bounded('fixture mailpit list', 50, () => new Promise<never>(() => undefined))).rejects.toThrow(
      'fixture mailpit list exceeded 0.05s',
    );
  });

  it('rethrows a failing call under its own name, keeping the cause', async () => {
    const cause = Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    const failure = await bounded('fixture mailpit clear', 1000, () => Promise.reject(cause)).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe('fixture mailpit clear failed: fetch failed (ECONNREFUSED)');
    expect((failure as Error).cause).toBe(cause);
    expect(failure).not.toBeInstanceOf(FixtureDeadlineError);
  });

  it("aborts the signal it handed out when the caller's own signal aborts, before or during the call", async () => {
    const early = new AbortController();
    early.abort();
    let first: AbortSignal | undefined;
    await bounded('fixture GET /early', 1000, async (signal) => (first = signal), early.signal);
    expect(first?.aborted).toBe(true);

    const late = new AbortController();
    let second: AbortSignal | undefined;
    const outcome = bounded(
      'fixture GET /late',
      1000,
      (signal) =>
        new Promise<never>((_, reject) => {
          second = signal;
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
      late.signal,
    );
    late.abort();
    await expect(outcome).rejects.toThrow('fixture GET /late failed: aborted');
    expect(second?.aborted).toBe(true);
  });
});

describe('boundedProcess', () => {
  const options = { encoding: 'utf8' } as const;

  it('returns the result of a process that exits, including a non-zero status', () => {
    const ok = boundedProcess('fixture psql query', 5000, process.execPath, ['-e', 'console.log(7)'], options);
    expect(ok.stdout.trim()).toBe('7');
    const failed = boundedProcess('fixture psql query', 5000, process.execPath, ['-e', 'process.exit(3)'], options);
    expect(failed.status).toBe(3);
  });

  it('kills a process that outlives its deadline and says so under the call name', () => {
    const began = Date.now();
    expect(() =>
      boundedProcess('fixture psql query', 200, process.execPath, ['-e', 'setTimeout(()=>{}, 30000)'], options),
    ).toThrow('fixture psql query exceeded 0.2s (' + process.execPath + ' killed)');
    expect(Date.now() - began).toBeLessThan(5000);
  });

  it('reports a process that cannot start under the call name', () => {
    expect(() => boundedProcess('fixture psql query', 1000, '/nonexistent/docker', [], options)).toThrow(
      /^fixture psql query failed: .*ENOENT/,
    );
  });
});

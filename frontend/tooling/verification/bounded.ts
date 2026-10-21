import { spawnSync, type SpawnSyncOptionsWithStringEncoding, type SpawnSyncReturns } from 'node:child_process';

/**
 * Deadlines of the calls a live fixture makes to anything outside the test process. They are failure detectors,
 * never waits: a call that exceeds its deadline fails and names itself, with no retry, and a slow run is fixed at
 * its cause rather than by raising a number here. Each is far above what the call takes on a loaded CI worker
 * (a fixture API call, mail lookup or psql statement answers in well under two seconds) and below the 120 s test
 * timeout, so one stalled call cannot hide which step it was.
 */
export const fixtureDeadlines = {
  /** One backend API call, response body included. */
  api: 15_000,
  /** One Mailpit call (list, message, delete). */
  mail: 10_000,
  /** One psql statement through `docker exec`. */
  database: 10_000,
  /** Each probe of the liveness gate: an idle service answers these at once. */
  probe: 5_000,
} as const;

function seconds(ms: number) {
  return `${ms / 1000}s`;
}

/** A fixture call that did not finish in time. The message names the call and the deadline. */
export class FixtureDeadlineError extends Error {
  override readonly name = 'FixtureDeadlineError';
  constructor(
    readonly label: string,
    readonly deadlineMs: number,
    detail?: string,
  ) {
    super(`${label} exceeded ${seconds(deadlineMs)}${detail ? ` (${detail})` : ''}`);
  }
}

function describe(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  const code = (error.cause as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? `${error.message} (${code})` : error.message;
}

/**
 * Runs one asynchronous fixture call under a deadline. The operation receives a signal that aborts at the deadline,
 * or as soon as the caller's own `outer` signal aborts, and the result rejects at the deadline even if the operation
 * ignores that signal. A failure of the operation is rethrown under the same label, so every fixture error says which
 * call it came from. Only `abort()` and the `abort` event are used, so the helper type-checks under the React Native
 * globals of the mobile live tests as well as under Node.
 */
export async function bounded<T>(
  label: string,
  deadlineMs: number,
  operation: (signal: AbortSignal) => Promise<T>,
  outer?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const expired = new FixtureDeadlineError(label, deadlineMs);
  const forward = () => controller.abort();
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener('abort', forward, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(expired);
      controller.abort();
    }, deadlineMs);
  });
  try {
    return await Promise.race([operation(controller.signal), deadline]);
  } catch (error) {
    if (error === expired) throw error;
    throw new Error(`${label} failed: ${describe(error)}`, { cause: error });
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', forward);
  }
}

/**
 * Synchronous counterpart for `docker exec` calls whose callers are synchronous. The child is killed at the
 * deadline; a child that was killed or could not start is reported under the label instead of as a bare exit code.
 * A normal non-zero exit is returned for the caller to judge.
 */
export function boundedProcess(
  label: string,
  deadlineMs: number,
  program: string,
  args: string[],
  options: Omit<SpawnSyncOptionsWithStringEncoding, 'timeout' | 'killSignal'>,
): SpawnSyncReturns<string> {
  const result = spawnSync(program, args, { ...options, timeout: deadlineMs, killSignal: 'SIGKILL' });
  if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT')
    throw new FixtureDeadlineError(label, deadlineMs, `${program} killed`);
  if (result.error) throw new Error(`${label} failed: ${describe(result.error)}`, { cause: result.error });
  if (result.signal) throw new Error(`${label} failed: ${program} was killed by ${result.signal}`);
  return result;
}

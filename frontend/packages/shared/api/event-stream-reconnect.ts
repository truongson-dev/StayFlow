import { ApiRequestError } from './http-client';

/** A refusal reconnecting cannot cure: the session, access or stream itself is gone, so the app must act. */
const REFUSED_STATUSES: readonly number[] = [401, 403, 404];
const MAX_BACKOFF_MS = 30_000;
const MAX_CONFIGURED_RECONNECTS = 10;

export interface ReconnectingStreamOptions {
  signal: AbortSignal;
  /** False once the owner stopped or replaced this run; the loop then ends at its next check. */
  current: () => boolean;
  /**
   * Opens one connection. Resolves on a clean EOF and rejects when the connection fails. `healthy` is called once the
   * stream has delivered something valid, so a connection that served the app before it ended starts the backoff and
   * the reconnect allowance over.
   */
  connect: (attempt: number, healthy: () => void) => Promise<void>;
  /** Reconnects allowed after the first connection, or after a healthy one, as `reconnectLimit` clamps them. */
  reconnects: number;
  /** The first delay; it doubles with each connection that ends without being healthy, up to 30 seconds. */
  retryDelayMs?: number;
  /** Before each connection; `attempt` is 0 for the first. */
  onAttempt?: (attempt: number) => void;
  onError?: (error: unknown) => void;
  /** A connection ended or failed and another may follow. */
  onRetry?: () => void;
  /** The loop will not reconnect: the stream was refused (401, 403, 404) or the reconnects are spent. */
  onGiveUp?: () => void;
}

/** What an app configured (`maxReconnects`) or, when it set nothing, the stream's own default; 0 to 10 when configured. */
export function reconnectLimit(configured: number | undefined, fallback: number): number {
  return configured === undefined ? fallback : Math.max(0, Math.min(MAX_CONFIGURED_RECONNECTS, configured));
}

/**
 * Keeps one event stream connected: backs off 1s, 2s, 4s... (30s at most) over connections that never became healthy,
 * starts over after one that did, and stops on a refusal or a stop.
 */
export async function runReconnectingStream(options: ReconnectingStreamOptions): Promise<void> {
  const { signal, current, reconnects } = options;
  // `attempt` counts connections; `unhealthy` counts the connections in a row that ended without serving anything.
  let unhealthy = 0;
  for (let attempt = 0; current(); attempt++) {
    options.onAttempt?.(attempt);
    let served = false;
    try {
      await options.connect(attempt, () => {
        served = true;
      });
      if (!current()) return;
      options.onRetry?.();
    } catch (error: unknown) {
      if (!current()) return;
      options.onError?.(error);
      if (
        error instanceof ApiRequestError &&
        error.error.kind === 'http' &&
        REFUSED_STATUSES.includes(error.error.status)
      ) {
        options.onGiveUp?.();
        return;
      }
      options.onRetry?.();
    }
    if (!current()) return;
    unhealthy = served ? 1 : unhealthy + 1;
    if (unhealthy > reconnects) {
      options.onGiveUp?.();
      return;
    }
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = setTimeout(finish, Math.min(MAX_BACKOFF_MS, (options.retryDelayMs ?? 1000) * 2 ** (unhealthy - 1)));
      signal.addEventListener('abort', finish, { once: true });
      if (signal.aborted) finish();
    });
  }
}

/**
 * The owner of one stream: `start()` replaces any earlier run and resolves when it ends, `stop()` ends it. The app owns
 * both calls, so a token, session or scope change recreates the subscription instead of reusing a stale one.
 */
export function createStreamOwner(run: (control: { signal: AbortSignal; current: () => boolean }) => Promise<void>) {
  let active: AbortController | undefined;
  return {
    start() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      return run({ signal: controller.signal, current: () => active === controller && !controller.signal.aborted });
    },
    stop() {
      active?.abort();
      active = undefined;
    },
  };
}

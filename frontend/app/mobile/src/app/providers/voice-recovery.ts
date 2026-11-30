import { runAbortable } from '@repo/shared/lib';
import { ApiRequestError } from '@repo/shared/api';
import { VoiceMediaError } from '@repo/shared/platform';

function retryable(error: unknown) {
  if (error instanceof ApiRequestError) {
    const detail = error.error;
    return (
      detail.kind === 'network' ||
      (detail.kind === 'http' && (detail.status === 408 || detail.status === 429 || detail.status >= 500))
    );
  }
  if (error instanceof VoiceMediaError)
    return ['CONNECT_FAILED', 'CONNECT_TIMEOUT', 'APP_INACTIVE'].includes(error.failure);
  return error instanceof Error && error.name === 'AbortError';
}

/** Mobile keeps channel intent after transport loss. Each attempt verifies duty before creating a new session. */
export function createVoiceRecovery(options: {
  reconnect(): Promise<void>;
  stop(): Promise<void>;
  current(): boolean;
  onError(error: unknown): void;
}) {
  let active: AbortController | null = null;
  return {
    start() {
      if (active || !options.current()) return;
      const controller = new AbortController();
      active = controller;
      void (async () => {
        while (!controller.signal.aborted && options.current()) {
          try {
            await options.reconnect();
            return;
          } catch (error) {
            if (controller.signal.aborted || !options.current()) return;
            options.onError(error);
            if (!retryable(error)) {
              await options.stop();
              return;
            }
          }
          await runAbortable(
            (signal) =>
              new Promise<void>((resolve) => {
                const timer = setTimeout(resolve, 3000);
                signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
              }),
            { signal: controller.signal },
          );
        }
      })()
        .catch((error: unknown) => {
          if (!controller.signal.aborted) options.onError(error);
        })
        .finally(() => {
          if (active === controller) active = null;
        });
    },
    stop() {
      active?.abort();
      active = null;
    },
  };
}

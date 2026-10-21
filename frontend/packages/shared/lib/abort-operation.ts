/** Portable cancellation/deadline support; React Native does not expose every
 * static AbortSignal helper. The underlying operation must honor its signal or
 * perform its own generation-safe cleanup when its result arrives late.
 */
export function runAbortable<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectAbort: (() => void) | undefined;
  const pending = new Promise<T>((resolve, reject) => {
    rejectAbort = () => {
      const error = new Error('Operation aborted or timed out');
      error.name = 'AbortError';
      reject(error);
    };
    controller.signal.addEventListener('abort', rejectAbort, { once: true });
    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) {
      abort();
      return;
    }
    if (options.timeoutMs !== undefined) timer = setTimeout(abort, options.timeoutMs);
    try {
      operation(controller.signal).then(resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
  return pending.finally(() => {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
    if (rejectAbort) controller.signal.removeEventListener('abort', rejectAbort);
  });
}

/** AbortSignal.throwIfAborted is unavailable on supported React Native versions. */
export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    const error = new Error('Operation aborted');
    error.name = 'AbortError';
    throw error;
  }
}

/** Cookie responses must settle in order across StrictMode runtimes and same-origin tabs. */
const queues = new Map<string, Promise<unknown>>();

export async function coordinateGuestCookieOperation<T>(baseUrl: string, run: () => Promise<T>): Promise<T> {
  const origin = new URL(baseUrl).origin;
  const previous = queues.get(origin) ?? Promise.resolve();
  const result = previous
    .catch(() => undefined)
    .then(async () => {
      if (typeof navigator !== 'undefined' && navigator.locks?.request)
        return await navigator.locks.request('stayflow:guest-device-session', run);
      return await run();
    });
  queues.set(origin, result);
  const release = () => {
    if (queues.get(origin) === result) queues.delete(origin);
  };
  void result.then(release, release);
  return await result;
}

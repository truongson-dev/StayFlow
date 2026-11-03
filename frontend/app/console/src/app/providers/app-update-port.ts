import type { AppUpdateNotice } from '@repo/entities/app-update';
import type { AppUpdatePort } from '@repo/features/monitor-app-update';

export function createConsoleUpdatePort(
  currentBuild: string,
  basePath: string,
  isBusy: () => boolean,
  confirmReload: () => boolean,
): AppUpdatePort {
  const cacheKey = `stayflow.console-release:${basePath}`;
  const read = async (signal: AbortSignal): Promise<AppUpdateNotice | null> => {
    const response = await fetch(`${basePath}/client-release`, { cache: 'no-store', signal, credentials: 'omit' });
    if (!response.ok) throw new Error('Release check failed');
    const payload: unknown = await response.json();
    if (
      !payload ||
      typeof payload !== 'object' ||
      !('build' in payload) ||
      typeof payload.build !== 'string' ||
      !/^[a-zA-Z0-9._-]{1,100}$/.test(payload.build)
    )
      throw new Error('Invalid release metadata');
    return payload.build !== currentBuild ? { id: payload.build, action: 'reload' } : null;
  };
  const check = async (signal: AbortSignal) => {
    const run = async () => {
      try {
        const stored = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
        if (
          stored?.forBuild === currentBuild &&
          typeof stored.at === 'number' &&
          Date.now() - stored.at >= 0 &&
          Date.now() - stored.at < 60_000
        ) {
          if (stored.build === null) return null;
          if (typeof stored.build === 'string' && /^[a-zA-Z0-9._-]{1,100}$/.test(stored.build))
            return { id: stored.build, action: 'reload' as const };
        }
      } catch {
        /* Storage is optional. */
      }
      const notice = await read(signal);
      try {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({ forBuild: currentBuild, build: notice?.id ?? null, at: Date.now() }),
        );
      } catch {
        /* Private mode */
      }
      return notice;
    };
    return navigator.locks ? navigator.locks.request(cacheKey, { signal }, run) : run();
  };
  return {
    poll: true,
    active: () => document.visibilityState === 'visible' && navigator.onLine,
    subscribe: (listener) => {
      const visibility = () => listener();
      document.addEventListener('visibilitychange', visibility);
      window.addEventListener('online', visibility);
      return () => {
        document.removeEventListener('visibilitychange', visibility);
        window.removeEventListener('online', visibility);
      };
    },
    check,
    apply: async (notice) => {
      if (isBusy()) return 'busy';
      if (!confirmReload()) return 'cancelled';
      if (isBusy()) return 'busy';
      const fresh = await read(AbortSignal.timeout(10_000));
      if (!fresh || fresh.id !== notice.id) return 'cancelled';
      if (isBusy()) return 'busy';
      window.location.reload();
      return 'started';
    },
  };
}

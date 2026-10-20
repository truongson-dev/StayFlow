import type { StoragePort } from '@repo/shared/platform';
import type { AppUpdateController, AppUpdatePort, AppUpdateState } from './app-update-port';

const dismissedKey = 'stayflow.app-update.dismissed.v1';

/** Remembers the one release whose banner the user closed, in the app's own durable storage. */
export function storedAppUpdateDismissal(storage: StoragePort): NonNullable<AppUpdatePort['dismissal']> {
  return {
    read: () => storage.get(dismissedKey),
    write: (id) => storage.set(dismissedKey, id),
  };
}

/**
 * One monitor per app runtime. Reads never affect authentication, queries or transactions. Every check outcome is
 * kept in the state (`check`), so a failed read is shown as "Chưa kiểm tra được" instead of looking up to date.
 */
export function createAppUpdateMonitor(
  port: AppUpdatePort,
  clock = () => Date.now(),
  random = Math.random,
): AppUpdateController {
  let state: AppUpdateState = {
    notice: null,
    applying: false,
    error: null,
    check: 'idle',
    installed: null,
    progress: null,
    dismissed: null,
  };
  const interval = port.pollInterval ?? 15 * 60_000;
  const listeners = new Set<() => void>();
  let connected = false,
    lastSuccess = -Infinity,
    lastAttempt = -Infinity,
    failures = 0;
  let refreshPending = false;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;
  let stop: (() => void) | undefined;
  let stopProgress: (() => void) | undefined;
  const emit = (patch: Partial<AppUpdateState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const cancelTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const schedule = () => {
    cancelTimer();
    if (!connected || !port.active() || (!port.poll && failures === 0)) return;
    const delay = failures ? Math.min(interval, 60_000 * 2 ** Math.min(failures - 1, 4)) : interval;
    timer = setTimeout(() => void check(), delay * (0.8 + random() * 0.4));
  };
  const check = async ({ manual = false }: { manual?: boolean } = {}) => {
    // A manual check is the user's explicit request: it skips the throttle, never an in-flight read.
    if (!connected || !port.active() || request || (!manual && clock() - lastAttempt < 10_000)) return;
    refreshPending = false;
    const epoch = generation;
    const current = new AbortController();
    request = current;
    lastAttempt = clock();
    const owned = () => connected && epoch === generation;
    const timeout = setTimeout(() => current.abort(), 10_000);
    emit({ check: 'checking' });
    try {
      const notice = await new Promise<Awaited<ReturnType<AppUpdatePort['check']>>>((resolve, reject) => {
        const abort = () => reject(new Error('Update check cancelled'));
        current.signal.addEventListener('abort', abort, { once: true });
        void port
          .check(current.signal)
          .then(resolve, reject)
          .finally(() => current.signal.removeEventListener('abort', abort));
      });
      if (!owned() || current.signal.aborted) return;
      failures = 0;
      lastSuccess = clock();
      emit({ notice, check: 'done' });
    } catch {
      // Retain the last known notice; connectivity failures never block work or log secrets, but are shown.
      if (owned()) {
        failures++;
        emit({ check: 'failed' });
      }
    } finally {
      clearTimeout(timeout);
      if (request === current) request = undefined;
      if (owned() && refreshPending) {
        // A Store event during an in-flight read must remain pending if the app backgrounds.
        // The old response cannot consume the event or postpone it by the foreground TTL.
        lastSuccess = -Infinity;
        lastAttempt = -Infinity;
        if (port.active()) void check();
      } else if (owned()) schedule();
    }
  };
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    check,
    clearError: () => emit({ error: null }),
    dismiss: () => {
      const id = state.notice?.id;
      if (!id || state.dismissed === id) return;
      emit({ dismissed: id });
      void port.dismissal?.write(id).catch(() => undefined);
    },
    connect: () => {
      stop?.();
      request?.abort();
      request = undefined;
      cancelTimer();
      const epoch = ++generation;
      connected = true;
      lastAttempt = -Infinity;
      refreshPending = false;
      stopProgress?.();
      stopProgress = port.progress?.((fraction) => {
        if (epoch === generation) emit({ progress: fraction });
      });
      void port.dismissal?.read().then(
        (dismissed) => {
          if (epoch === generation && dismissed && !state.dismissed) emit({ dismissed });
        },
        // Remembering a closed banner is a convenience; without it the banner shows again.
        () => undefined,
      );
      if (port.installed && !state.installed)
        void port.installed().then(
          (installed) => {
            if (epoch === generation && installed) emit({ installed });
          },
          // The running build stays unknown; the check reports the failure it causes.
          () => undefined,
        );
      stop = port.subscribe((force) => {
        if (force) {
          lastSuccess = -Infinity;
          lastAttempt = -Infinity;
          if (request) refreshPending = true;
        }
        if (!port.active()) {
          cancelTimer();
          return;
        }
        if (clock() - lastSuccess >= 5 * 60_000) void check();
        else schedule();
      });
      void check();
      return () => {
        if (epoch !== generation) return;
        connected = false;
        ++generation;
        stop?.();
        stopProgress?.();
        stopProgress = undefined;
        cancelTimer();
        request?.abort();
        request = undefined;
      };
    },
    apply: async () => {
      if (!state.notice || state.applying) return;
      const notice = state.notice;
      emit({ applying: true, error: null });
      try {
        const result = await port.apply(notice);
        if (result === 'busy') emit({ error: 'busy' });
        // Store opening is not installation. Keep the indicator until an authoritative check clears it.
      } catch {
        emit({ error: 'failed' });
      } finally {
        emit({ applying: false });
        lastSuccess = -Infinity;
        if (connected) schedule();
      }
    },
  };
}

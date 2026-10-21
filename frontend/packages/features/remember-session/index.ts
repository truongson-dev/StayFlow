import { createStore } from 'zustand/vanilla';
import { z } from 'zod';
import { authenticatedSessionSchema, type AuthenticatedSession, type SessionStore } from '@repo/entities/session';
import { ApiRequestError } from '@repo/shared/api';
import type { CoordinatedStoragePort } from '@repo/shared/platform';

const recordSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  savedAt: z.number().finite(),
  session: authenticatedSessionSchema,
});
type SavedSession = z.infer<typeof recordSchema>;

/** Scope credentials to the configured server and property; SecureStore accepts only these key characters. */
export function sessionStorageKey(apiBaseUrl: string, accommodationId: string) {
  return `stayflow.session.v1.${Array.from(JSON.stringify([apiBaseUrl.replace(/\/$/, ''), accommodationId]))
    .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('')}`;
}

export interface RememberSessionDependencies {
  storage: CoordinatedStoragePort;
  key: string;
  sessionStore: SessionStore;
  exchange: (refreshToken: string, signal: AbortSignal) => Promise<AuthenticatedSession>;
  /** App owns cache/resource cleanup when another extension window changes credentials. */
  adopt: (install: () => void, sameSession: boolean) => Promise<void>;
  now?: () => number;
}

/** No password, OTP, identity cache or unfinished work-shift ticket is persisted. */
export function createRememberSession({
  storage,
  key,
  sessionStore,
  exchange,
  adopt,
  now = Date.now,
}: RememberSessionDependencies) {
  const store = createStore<{ status: 'restoring' | 'ready' | 'error'; error: unknown }>(() => ({
    status: 'restoring',
    error: null,
  }));
  let last: SavedSession | null = null;
  let lastRaw: string | null = null;
  let dirty = false;
  let sequence = 0;
  let unsubscribe: (() => void) | undefined;
  let initial: Promise<void> | null = null;
  let connected = false;
  let generation = 0;
  const fail = (error: unknown) => {
    store.setState({ status: 'error', error });
  };

  async function read(): Promise<{ record: SavedSession | null; raw: string | null }> {
    const raw = await storage.get(key);
    if (!raw) return { record: null, raw: null };
    try {
      const record = recordSchema.parse(JSON.parse(raw));
      if (!record.session.refreshToken) throw new Error('No refresh token');
      return { record, raw };
    } catch {
      await storage.remove(key);
      return { record: null, raw: null };
    }
  }
  async function save() {
    const state = sessionStore.getState();
    dirty = true;
    if (state.credentialKind !== 'human' || !state.session?.refreshToken || !('serverTime' in state.session)) {
      await storage.remove(key);
      last = null;
      lastRaw = null;
    } else {
      const record: SavedSession = {
        version: 1,
        id: last?.id ?? `${now()}-${++sequence}-${Math.random().toString(36).slice(2)}`,
        savedAt: now(),
        session: {
          ...state.session,
          // Advance server time by elapsed monotonic time before persisting. Never restart the original TTL.
          serverTime: new Date(Date.parse(state.session.expiresAt) - sessionStore.accessRemainingMs()).toISOString(),
        },
      };
      const raw = JSON.stringify(record);
      await storage.set(key, raw);
      last = record;
      lastRaw = raw;
    }
    dirty = false;
  }
  async function sync() {
    if (dirty) {
      // Another window's logout/account change wins over a previously failed local write.
      if ((await storage.get(key)) === lastRaw) {
        await save();
        return;
      }
      dirty = false;
    }
    const { record, raw } = await read();
    if (raw === lastRaw) return;
    const same = record !== null && last?.id === record.id && sessionStore.getState().session !== null;
    await adopt(() => {
      if (!record) sessionStore.getState().clear();
      else {
        // Wall time is used only between processes. A cold start always obtains fresh server timing.
        const elapsed = Math.max(0, now() - record.savedAt);
        const session = {
          ...record.session,
          serverTime: new Date(Date.parse(record.session.serverTime) + elapsed).toISOString(),
        };
        if (same) sessionStore.getState().rotate(sessionStore.getState().revision, session);
        else sessionStore.getState().establish(session);
      }
    }, same);
    last = record;
    lastRaw = raw;
  }
  async function restore() {
    if (initial) return initial;
    store.setState({ status: 'restoring', error: null });
    const request = storage
      .exclusive(key, async () => {
        if (dirty) {
          await sync();
          return;
        }
        const { record, raw } = await read();
        last = record;
        lastRaw = raw;
        if (!record) {
          if (sessionStore.getState().session) await adopt(() => sessionStore.getState().clear(), false);
          return;
        }
        const revision = sessionStore.getState().revision;
        const started = sessionStore.now();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
          const session = await exchange(record.session.refreshToken!, controller.signal);
          if (sessionStore.getState().revision !== revision) return;
          await adopt(() => sessionStore.getState().establish(session, 'human', started), false);
          await save();
        } catch (error) {
          // Network/5xx errors keep the saved credential. Only authoritative rejection discards it.
          if (error instanceof ApiRequestError && error.error.kind === 'http' && error.error.status === 401) {
            await storage.remove(key);
            last = null;
            lastRaw = null;
            await adopt(() => sessionStore.getState().clear(), false);
            return;
          }
          throw error;
        } finally {
          clearTimeout(timeout);
        }
      })
      .then(() => {
        store.setState({ status: 'ready', error: null });
      }, fail);
    initial = request;
    void request.finally(() => {
      initial = null;
    });
    return request;
  }
  return {
    store,
    restore,
    connect() {
      if (connected) return;
      connected = true;
      const current = ++generation;
      unsubscribe = storage.subscribe?.(key, () => {
        if (!connected || current !== generation) return;
        void storage
          .exclusive(key, async () => {
            if (!connected || current !== generation || store.getState().status !== 'ready') return;
            await sync();
          })
          .catch(fail);
      });
      void restore();
    },
    disconnect() {
      connected = false;
      generation++;
      unsubscribe?.();
      unsubscribe = undefined;
    },
    /** Application transitions hold the platform lock across sync, BE rotation and durable write. */
    async run<T>(operation: () => Promise<T>): Promise<T> {
      return storage.exclusive(key, async () => {
        try {
          await sync();
        } catch (error) {
          fail(error);
          throw error;
        }
        const before = sessionStore.getState();
        let outcome: { ok: true; value: T } | { ok: false; error: unknown };
        try {
          outcome = { ok: true, value: await operation() };
        } catch (error) {
          outcome = { ok: false, error };
        }
        const after = sessionStore.getState();
        if (after.revision !== before.revision) {
          if (after.scopeId !== before.scopeId) last = null;
          try {
            await save();
          } catch (error) {
            fail(error);
            throw error;
          }
        }
        if (!outcome.ok) throw outcome.error;
        return outcome.value;
      });
    },
    /** Invoke inside run before sign-out starts its network request. */
    async forget() {
      await storage.remove(key);
      last = null;
      lastRaw = null;
      dirty = false;
    },
    /** Recovery screen may discard a saved session without making a network request. */
    async discard() {
      await storage.exclusive(key, async () => {
        await storage.remove(key);
        last = null;
        lastRaw = null;
        dirty = false;
        await adopt(() => sessionStore.getState().clear(), false);
      });
      store.setState({ status: 'ready', error: null });
    },
  };
}

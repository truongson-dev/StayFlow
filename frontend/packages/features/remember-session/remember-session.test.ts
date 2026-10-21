import { describe, expect, it, vi } from 'vitest';
import { createSessionStore, type AuthenticatedSession } from '@repo/entities/session';
import { ApiRequestError } from '@repo/shared/api';
import type { CoordinatedStoragePort } from '@repo/shared/platform';
import { createRememberSession, sessionStorageKey, type RememberSessionDependencies } from './index';

const date = Date.parse('2026-09-11T12:00:00Z');
const session = (version = 1): AuthenticatedSession => ({
  status: 'AUTHENTICATED',
  accessToken: `access-${version}`,
  refreshToken: `refresh-${version}`,
  expiresAt: new Date(date + 900000).toISOString(),
  serverTime: new Date(date).toISOString(),
  tokenType: 'Bearer',
});
function fixtureStorage() {
  let value: string | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const storage: CoordinatedStoragePort = {
    get: vi.fn(async () => value),
    set: vi.fn(async (_key, next) => {
      value = next;
      listeners.forEach((fn) => fn());
    }),
    remove: vi.fn(async () => {
      value = null;
      listeners.forEach((fn) => fn());
    }),
    exclusive<T>(_key: string, fn: () => Promise<T>): Promise<T> {
      const task = queue.catch(() => undefined).then(fn);
      queue = task;
      return task;
    },
    subscribe: (_key, fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
  return {
    storage,
    get value() {
      return value;
    },
    settle: () => queue,
  };
}
function runtime(
  storage: CoordinatedStoragePort,
  exchange = vi.fn<RememberSessionDependencies['exchange']>(async () => session(2)),
) {
  let clock = 0;
  const sessionStore = createSessionStore(() => clock);
  const adopt = vi.fn(async (install: () => void) => install());
  const remembered = createRememberSession({
    storage,
    key: 'session',
    sessionStore,
    exchange,
    adopt,
    now: () => date + clock,
  });
  return {
    remembered,
    sessionStore,
    exchange,
    adopt,
    advance(ms: number) {
      clock += ms;
    },
    login: () => remembered.run(async () => sessionStore.getState().establish(session())),
  };
}

describe('remembered human sessions', () => {
  it('restores a fresh runtime via refresh, without extending a stored access deadline or persisting form data', async () => {
    const db = fixtureStorage();
    const first = runtime(db.storage);
    await first.login();
    first.advance(600000);
    await first.remembered.run(async () =>
      first.sessionStore.getState().rotate(first.sessionStore.getState().revision, session(2), 0),
    );
    const record = JSON.parse(db.value!);
    expect(Object.keys(record.session).sort()).toEqual(Object.keys(session()).sort());
    expect(record.session.serverTime).toBe(new Date(date + 600000).toISOString());
    const second = runtime(
      db.storage,
      vi.fn(async () => session(3)),
    );
    await second.remembered.restore();
    expect(second.exchange).toHaveBeenCalledWith('refresh-2', expect.any(AbortSignal));
    expect(second.sessionStore.getState().session?.accessToken).toBe('access-3');
    expect(JSON.parse(db.value!).session.refreshToken).toBe('refresh-3');
    expect(second.remembered.store.getState().status).toBe('ready');
  });
  it('does not establish credentials or destroy them on a network failure; retry restores them', async () => {
    const db = fixtureStorage();
    await runtime(db.storage).login();
    const exchange = vi
      .fn()
      .mockRejectedValueOnce(new ApiRequestError({ kind: 'network', message: 'offline' }))
      .mockResolvedValueOnce(session(2));
    const app = runtime(db.storage, exchange);
    await app.remembered.restore();
    expect(app.sessionStore.getState().session).toBeNull();
    expect(db.value).not.toBeNull();
    expect(app.remembered.store.getState().status).toBe('error');
    await app.remembered.restore();
    expect(app.remembered.store.getState().status).toBe('ready');
  });
  it('discards a revoked or shift-ended session only after the server rejects it', async () => {
    const db = fixtureStorage();
    await runtime(db.storage).login();
    const app = runtime(
      db.storage,
      vi.fn(async () => {
        throw new ApiRequestError({ kind: 'http', status: 401, message: 'WORK_SHIFT_ENDED' });
      }),
    );
    await app.remembered.restore();
    expect(db.value).toBeNull();
    expect(app.sessionStore.getState().session).toBeNull();
    expect(app.remembered.store.getState().status).toBe('ready');
  });
  it('removes corrupt records without calling the API', async () => {
    const db = fixtureStorage();
    await db.storage.set('session', '{broken');
    const app = runtime(db.storage);
    await app.remembered.restore();
    expect(db.value).toBeNull();
    expect(app.exchange).not.toHaveBeenCalled();
  });
  it('coalesces startup and serializes concurrent window restores so a refresh token is never replayed', async () => {
    const db = fixtureStorage();
    await runtime(db.storage).login();
    let next = 1;
    const used: string[] = [];
    const exchange = vi.fn(async (token: string) => {
      expect(token).toBe(`refresh-${next}`);
      used.push(token);
      return session(++next);
    });
    const a = runtime(db.storage, exchange),
      b = runtime(db.storage, exchange);
    await Promise.all([a.remembered.restore(), a.remembered.restore(), b.remembered.restore()]);
    expect(used).toEqual(['refresh-1', 'refresh-2']);
    await a.remembered.run(async () => {
      expect(a.sessionStore.getState().session?.refreshToken).toBe('refresh-3');
    });
  });
  it('clears durable credentials before an offline sign-out request and does not restore them later', async () => {
    const db = fixtureStorage();
    const app = runtime(db.storage);
    await app.login();
    await expect(
      app.remembered.run(async () => {
        await app.remembered.forget();
        expect(db.value).toBeNull();
        app.sessionStore.getState().clear();
        throw new Error('offline logout');
      }),
    ).rejects.toThrow('offline logout');
    const next = runtime(db.storage);
    await next.remembered.restore();
    expect(next.exchange).not.toHaveBeenCalled();
  });
  it('retains freshly rotated credentials in memory if storage fails, and retries saving without replaying refresh', async () => {
    const db = fixtureStorage();
    const app = runtime(db.storage);
    await app.login();
    vi.mocked(db.storage.set).mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(
      app.remembered.run(async () =>
        app.sessionStore.getState().rotate(app.sessionStore.getState().revision, session(2)),
      ),
    ).rejects.toThrow('disk unavailable');
    expect(app.remembered.store.getState().status).toBe('error');
    await app.remembered.restore();
    expect(JSON.parse(db.value!).session.refreshToken).toBe('refresh-2');
    expect(app.exchange).not.toHaveBeenCalled();
  });
  it('propagates another window logout and stops listening after disconnect', async () => {
    const db = fixtureStorage();
    const app = runtime(db.storage);
    await app.login();
    app.remembered.connect();
    await app.remembered.restore();
    await db.storage.remove('session');
    await vi.waitFor(() => expect(app.sessionStore.getState().session).toBeNull());
    app.remembered.disconnect();
  });
  it('does not resurrect a failed local write after another window has logged out', async () => {
    const db = fixtureStorage();
    const app = runtime(db.storage);
    await app.login();
    vi.mocked(db.storage.set).mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(
      app.remembered.run(async () =>
        app.sessionStore.getState().rotate(app.sessionStore.getState().revision, session(2)),
      ),
    ).rejects.toThrow();
    await db.storage.remove('session');
    await app.remembered.restore();
    expect(db.value).toBeNull();
    expect(app.sessionStore.getState().session).toBeNull();
  });
  it('clears stale in-memory credentials when retry discovers that the saved session is gone', async () => {
    const db = fixtureStorage();
    const app = runtime(db.storage);
    await app.login();
    await db.storage.remove('session');
    await app.remembered.restore();
    expect(app.sessionStore.getState().session).toBeNull();
    expect(app.exchange).not.toHaveBeenCalled();
  });
  it('does not save guest credentials or an unfinished sign-in flow', async () => {
    const db = fixtureStorage();
    const app = runtime(db.storage);
    await app.remembered.run(async () => undefined);
    expect(db.value).toBeNull();
    await app.remembered.run(async () =>
      app.sessionStore.getState().establish(
        {
          status: 'AUTHENTICATED',
          accessToken: 'guest',
          refreshToken: null,
          expiresAt: new Date(date + 900000).toISOString(),
          tokenType: 'Bearer',
        },
        'guest',
      ),
    );
    expect(db.value).toBeNull();
  });
  it('isolates properties and backend origins with SecureStore-compatible keys', () => {
    expect(sessionStorageKey('https://a.test', 'hotel')).toMatch(/^[a-zA-Z0-9._-]+$/);
    expect(sessionStorageKey('https://a.test/', 'hotel')).toBe(sessionStorageKey('https://a.test', 'hotel'));
    expect(sessionStorageKey('https://a.test', 'hotel')).not.toBe(sessionStorageKey('https://b.test', 'hotel'));
    expect(sessionStorageKey('https://a.test', 'hotel')).not.toBe(sessionStorageKey('https://a.test', 'other'));
  });
});

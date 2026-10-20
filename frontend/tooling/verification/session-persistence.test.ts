import { describe, expect, it, vi } from 'vitest';
import { createAppRuntime as createExtensionRuntime } from '../../app/extension/src/app/providers/runtime';
import { createAppRuntime as createMobileRuntime } from '../../app/mobile/src/app/providers/runtime';
import type { CoordinatedStoragePort } from '../../packages/shared/platform';

const base = Date.parse('2026-09-11T12:00:00Z');
const tokens = (n: number) => ({
  status: 'AUTHENTICATED',
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  expiresAt: new Date(base + 900000).toISOString(),
  serverTime: new Date(base).toISOString(),
  tokenType: 'Bearer',
});
const transport = tokens;
function storageFixture() {
  let value: string | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  const storage: CoordinatedStoragePort = {
    get: async () => value,
    set: async (_key, next) => {
      value = next;
    },
    remove: async () => {
      value = null;
    },
    exclusive<T>(_key: string, fn: () => Promise<T>): Promise<T> {
      const task = tail.catch(() => undefined).then(fn);
      tail = task;
      return task;
    },
  };
  return {
    storage,
    get value() {
      return value;
    },
  };
}
for (const [name, createRuntime] of [
  ['Extension', createExtensionRuntime],
  ['Mobile', createMobileRuntime],
] as const)
  describe(`${name} durable authentication composition`, () => {
    it('awaits persisted sign-in, recreates runtime, refreshes publicly, and forgets before offline sign-out', async () => {
      const db = storageFixture();
      let version = 0;
      const fetcher = vi.fn<typeof fetch>(async (url, init) => {
        const path = String(url);
        if (path.endsWith('/otp/request')) return Response.json({ challengeId: 'owner-challenge' });
        if (path.endsWith('/otp/verify')) return Response.json(transport(++version));
        if (path.endsWith('/refresh')) {
          expect(new Headers(init?.headers).get('Authorization')).toBeNull();
          expect(JSON.parse(String(init?.body)).token).toBe(`refresh-${version}`);
          return Response.json(tokens(++version));
        }
        if (path.endsWith('/sign-out')) {
          expect(db.value).toBeNull();
          throw new TypeError('offline');
        }
        throw new Error('Unexpected request');
      });
      const config = { apiBaseUrl: 'https://fixture.test' };
      const options = { fetcher, now: () => 0, persistence: { storage: db.storage, key: 'test-session' } };
      const first = createRuntime(config, options);
      await first.rememberedSession!.restore();
      await first.signIn.requestEmailOtp({ type: 'OWNER', email: 'owner@example.test', password: 'test-password' });
      expect(db.value).toBeNull();
      await first.signIn.verifyEmailOtp('000042');
      expect(JSON.parse(db.value!).session.refreshToken).toBe('refresh-1');
      expect(db.value).not.toContain('test-password');
      expect(db.value).not.toContain('owner@example.test');
      first.signIn.dispose();
      first.recovery.dispose();
      first.queryClient.clear();
      const second = createRuntime(config, options);
      await second.rememberedSession!.restore();
      expect(second.sessionStore.getState().session?.accessToken).toBe('access-2');
      await second.refreshSession.refresh();
      expect(JSON.parse(db.value!).session.refreshToken).toBe('refresh-3');
      await expect(second.signOut.signOut()).rejects.toThrow();
      expect(second.sessionStore.getState().session).toBeNull();
      const third = createRuntime(config, options);
      await third.rememberedSession!.restore();
      expect(third.sessionStore.getState().session).toBeNull();
      expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/refresh'))).toHaveLength(2);
      for (const runtime of [second, third]) {
        runtime.signIn.dispose();
        runtime.recovery.dispose();
        runtime.queryClient.clear();
      }
    });
    it('stores a staff session immediately after OTP and restores without a duty request', async () => {
      const db = storageFixture();
      const fetcher: typeof fetch = async (url) => {
        const path = String(url);
        if (path.endsWith('/otp/request')) return Response.json({ challengeId: 'challenge' });
        if (path.endsWith('/otp/verify')) return Response.json(tokens(1));
        if (path.endsWith('/refresh')) return Response.json(tokens(2));
        throw new Error('Unexpected request');
      };
      const options = { fetcher, now: () => 0, persistence: { storage: db.storage, key: 'staff-session' } };
      const runtime = createRuntime({ apiBaseUrl: 'https://fixture.test' }, options);
      await runtime.rememberedSession!.restore();
      await runtime.signIn.requestEmailOtp({
        type: 'STAFF',
        email: 'staff@example.test',
        password: 'test-password',
      });
      expect(db.value).toBeNull();
      await runtime.signIn.verifyEmailOtp('123456');
      expect(JSON.parse(db.value!).session.refreshToken).toBe('refresh-1');
      const reopened = createRuntime({ apiBaseUrl: 'https://fixture.test' }, options);
      await reopened.rememberedSession!.restore();
      expect(reopened.sessionStore.getState().session?.refreshToken).toBe('refresh-2');
      for (const app of [runtime, reopened]) {
        app.signIn.dispose();
        app.recovery.dispose();
        app.queryClient.clear();
      }
    });
    it('persists revocation during an existing app transition without entering a nested transition', async () => {
      const db = storageFixture();
      const runtime = createRuntime(
        { apiBaseUrl: 'https://fixture.test' },
        { now: () => 0, persistence: { storage: db.storage, key: 'session' } },
      );
      await runtime.transition('test-login', async () =>
        runtime.sessionStore.getState().establish({ ...tokens(1), status: 'AUTHENTICATED' }),
      );
      await runtime.transition('sign-out', () => runtime.beforeSessionEnds(runtime.clearLocalSession));
      expect(db.value).toBeNull();
      expect(runtime.sessionStore.getState().session).toBeNull();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      runtime.queryClient.clear();
    });
  });

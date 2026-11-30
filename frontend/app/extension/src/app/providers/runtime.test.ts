import { z } from 'zod';
import { onlineManager } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createAppRuntime } from './runtime';

const tokens = {
  serverTime: '2026-09-08T22:45:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'old-access',
  refreshToken: 'old-refresh',
  expiresAt: '2026-09-08T23:00:00Z',
  tokenType: 'Bearer',
};

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('application auth transition coordination', () => {
  it('coalesces refresh and rejects logout/login before they mutate anything; logout then uses rotated token', async () => {
    const pending = deferredResponse();
    const requests: { url: string; authorization: string | null }[] = [];
    const runtime = createAppRuntime(
      { apiBaseUrl: 'https://example.test' },
      {
        fetcher: async (input, init) => {
          const url = String(input);
          requests.push({ url, authorization: new Headers(init?.headers).get('Authorization') });
          return url.endsWith('/refresh') ? pending.promise : new Response(null, { status: 204 });
        },
      },
    );
    runtime.sessionStore.getState().establish(tokens);
    const refresh = runtime.refreshSession.refresh();
    expect(runtime.refreshSession.refresh()).toBe(refresh);
    await expect(runtime.signOut.signOut()).rejects.toThrow('Authentication is busy');
    await expect(
      runtime.signIn.requestEmailOtp({ type: 'OWNER', email: 'owner@example.test', password: 'test-only' }),
    ).rejects.toThrow('Authentication is busy');
    expect(runtime.sessionStore.getState().session?.accessToken).toBe('old-access');
    expect(requests.map((request) => request.url)).toEqual(['https://example.test/api/authentication/refresh']);
    pending.resolve(Response.json({ ...tokens, accessToken: 'new-access', refreshToken: 'new-refresh' }));
    await refresh;
    await runtime.signOut.signOut();
    expect(requests[1]?.authorization).toBe('Bearer new-access');
    expect(runtime.sessionStore.getState().session).toBeNull();
    runtime.signIn.dispose();
    runtime.queryClient.clear();
  });

  it('blocks logout and another login while sign-in is pending, then releases the gate on failure', async () => {
    const pending = deferredResponse();
    const requests: string[] = [];
    const runtime = createAppRuntime(
      { apiBaseUrl: 'https://example.test' },
      {
        fetcher: async (input) => {
          requests.push(String(input));
          return pending.promise;
        },
      },
    );
    const input = { type: 'OWNER' as const, email: 'owner@example.test', password: 'test-only' };
    const login = runtime.signIn.requestEmailOtp(input);
    await expect(runtime.signOut.signOut()).rejects.toThrow('Authentication is busy');
    await expect(runtime.signIn.requestEmailOtp(input)).rejects.toThrow('Authentication is busy');
    pending.resolve(Response.json({ code: 'INVALID_CREDENTIALS' }, { status: 401 }));
    await expect(login).rejects.toThrow();
    expect(requests).toEqual(['https://example.test/api/authentication/otp/request']);
    await expect(runtime.signOut.signOut()).resolves.toBeUndefined();
    runtime.signIn.dispose();
    runtime.queryClient.clear();
  });

  it('blocks a new login until staff logout finishes on the server', async () => {
    const pending = deferredResponse();
    const requests: string[] = [];
    const runtime = createAppRuntime(
      { apiBaseUrl: 'https://example.test' },
      {
        fetcher: async (input) => {
          requests.push(String(input));
          return pending.promise;
        },
      },
    );
    runtime.sessionStore.getState().establish(tokens);
    const logout = runtime.signOut.signOut();
    await expect(
      runtime.signIn.requestEmailOtp({
        type: 'STAFF',
        email: 'staff@example.test',
        password: 'test-only',
      }),
    ).rejects.toThrow('Authentication is busy');
    await expect(runtime.refreshSession.refresh()).rejects.toThrow('Authentication is busy');
    pending.resolve(new Response(null, { status: 204 }));
    await logout;
    expect(requests).toEqual(['https://example.test/api/authentication/sign-out']);
    runtime.signIn.dispose();
    runtime.queryClient.clear();
  });
});

// Offline writes must reject now, never become a delayed business action on reconnect.
it('fails an offline mutation immediately and does not replay it on reconnect', async () => {
  const runtime = createAppRuntime({ apiBaseUrl: 'https://example.test' });
  let attempts = 0;
  onlineManager.setOnline(false);
  try {
    const mutation = runtime.queryClient.getMutationCache().build(runtime.queryClient, {
      mutationFn: async () => {
        attempts++;
        throw new Error('Offline');
      },
    });
    await expect(mutation.execute(undefined)).rejects.toThrow('Offline');
    expect(mutation.state.isPaused).toBe(false);
    onlineManager.setOnline(true);
    await runtime.queryClient.resumePausedMutations();
    expect(attempts).toBe(1);
  } finally {
    onlineManager.setOnline(true);
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    runtime.queryClient.clear();
  }
});

it('refreshes one time before concurrent scoped and global requests and keeps the identity scope', async () => {
  let elapsed = 0;
  const pending = deferredResponse();
  const requests: { url: string; bearer: string | null }[] = [];
  const runtime = createAppRuntime(
    { apiBaseUrl: 'https://example.test' },
    {
      now: () => elapsed,
      fetcher: async (input, init) => {
        const url = String(input);
        requests.push({ url, bearer: new Headers(init?.headers).get('Authorization') });
        return url.endsWith('/refresh') ? pending.promise : Response.json({ value: 'ok' });
      },
    },
  );
  runtime.sessionStore.getState().establish(tokens);
  const scope = runtime.getSessionScope()!;
  const scoped = runtime.createScopedClient(scope);
  elapsed = 880000;
  const first = scoped.request('/private', z.object({ value: z.string() }));
  const second = runtime.client.request('/other-private', z.object({ value: z.string() }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(requests).toEqual([{ url: 'https://example.test/api/authentication/refresh', bearer: null }]);
  pending.resolve(Response.json({ ...tokens, accessToken: 'new-access', refreshToken: 'new-refresh' }));
  expect((await Promise.all([first, second])).every((result) => result.ok)).toBe(true);
  expect(requests.slice(1).map((request) => request.bearer)).toEqual(['Bearer new-access', 'Bearer new-access']);
  expect(runtime.getSessionScope()).toBe(scope);
  runtime.signIn.dispose();
  runtime.recovery.dispose();
  runtime.queryClient.clear();
});

it('ending duty leaves the login, inbox streams and ordinary push registration available', async () => {
  const runtime = createAppRuntime({ apiBaseUrl: 'https://example.test' });
  runtime.sessionStore.getState().establish(tokens);
  const stopped: string[] = [];
  runtime.resources.register({
    kind: 'voice',
    stop: () => {
      stopped.push('voice');
    },
  });
  runtime.resources.register({
    kind: 'stream',
    stop: () => {
      stopped.push('stream');
    },
  });
  runtime.resources.register({
    kind: 'push',
    stop: () => {
      stopped.push('push');
    },
  });
  const generation = runtime.resources.generation;
  await runtime.beforeDutyEnds(async () => undefined);
  expect(stopped).toEqual(['voice']);
  expect(runtime.resources.generation).toBe(generation);
  expect(runtime.sessionStore.getState().session).toEqual(tokens);
  runtime.signIn.dispose();
  runtime.recovery.dispose();
  runtime.queryClient.clear();
});

describe('recovery from a rejected access token', () => {
  const rejection = () => Response.json({ code: 'AUTHENTICATION_FAILED' }, { status: 401 });
  function sleptRuntime(refresh: () => Response) {
    // The device slept: the clock the store measures expiry with stood still, so the token still looks valid.
    const requests: { path: string; bearer: string | null }[] = [];
    const runtime = createAppRuntime(
      { apiBaseUrl: 'https://example.test' },
      {
        now: () => 0,
        fetcher: async (input, init) => {
          const path = new URL(String(input)).pathname;
          const bearer = new Headers(init?.headers).get('Authorization');
          requests.push({ path, bearer });
          if (path.endsWith('/refresh')) return refresh();
          return bearer === 'Bearer new-access' ? Response.json({ value: 'ok' }) : rejection();
        },
      },
    );
    runtime.sessionStore.getState().establish(tokens);
    return { runtime, requests };
  }
  const rotatedTokens = { ...tokens, accessToken: 'new-access', refreshToken: 'new-refresh' };
  const schema = z.object({ value: z.string() });

  it('refreshes once for concurrent global and scoped requests and resends each once', async () => {
    const { runtime, requests } = sleptRuntime(() => Response.json(rotatedTokens));
    const scope = runtime.getSessionScope()!;
    expect(runtime.sessionStore.accessRemainingMs()).toBeGreaterThan(30_000);
    const results = await Promise.all([
      runtime.client.request('/private', schema),
      runtime.createScopedClient(scope).request('/other-private', schema),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(requests.filter((request) => request.path.endsWith('/refresh'))).toHaveLength(1);
    expect(requests.filter((request) => request.bearer === 'Bearer new-access')).toHaveLength(2);
    expect(runtime.getSessionScope()).toBe(scope);
    expect(runtime.isTransitioning).toBe(false);
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    runtime.queryClient.clear();
  });

  it('ends the session when the refresh token is rejected too', async () => {
    const { runtime, requests } = sleptRuntime(() => rejection());
    const result = await runtime.client.request('/private', schema);
    expect(result).toMatchObject({ ok: false, error: { status: 401 } });
    expect(runtime.getSessionScope()).toBeNull();
    expect(requests.filter((request) => request.path.endsWith('/private'))).toHaveLength(1);
    expect(runtime.isTransitioning).toBe(false);
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    runtime.queryClient.clear();
  });
});

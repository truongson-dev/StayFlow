import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { createAppRuntime } from './runtime';

const tokens = {
  status: 'AUTHENTICATED' as const,
  accessToken: 'old-access',
  refreshToken: 'old-refresh',
  expiresAt: '2026-09-08T23:00:00Z',
  serverTime: '2026-09-08T22:45:00Z',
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

it('keeps the workspace transition pending until the new session is durably saved', async () => {
  let saved!: () => void;
  const write = new Promise<void>((resolve) => {
    saved = resolve;
  });
  const runtime = createAppRuntime(
    { apiBaseUrl: 'https://example.test' },
    {
      now: () => 0,
      fetcher: async (input) =>
        String(input).endsWith('/otp/request') ? Response.json({ challengeId: 'otp-1' }) : Response.json(tokens),
      persistence: {
        key: 'test-session',
        storage: {
          get: async () => null,
          set: () => write,
          remove: async () => undefined,
          exclusive: (_key, operation) => operation(),
        },
      },
    },
  );
  await runtime.signIn.requestEmailOtp({ type: 'OWNER', email: 'owner@example.test', password: 'test-only' });
  const observed: (string | null)[] = [];
  const unsubscribe = runtime.subscribeTransition(() => observed.push(runtime.getTransition()));
  const login = runtime.signIn.verifyEmailOtp('000042');
  await vi.waitFor(() => expect(runtime.sessionStore.getState().session).not.toBeNull());
  // Rendering the workspace now must not issue identity requests: scoped clients still reject them.
  expect(runtime.getTransition()).toBe('verify-email-otp');
  expect(observed).toEqual(['verify-email-otp']);
  saved();
  await login;
  expect(runtime.getTransition()).toBeNull();
  expect(observed).toEqual(['verify-email-otp', null]);
  unsubscribe();
  runtime.signIn.dispose();
  runtime.recovery.dispose();
  runtime.queryClient.clear();
});

it('warms the owner workspace before releasing the OTP transition', async () => {
  const pendingAccess = deferredResponse();
  const requests: string[] = [];
  const instant = '2026-09-08T22:45:00Z';
  const runtime = createAppRuntime(
    { apiBaseUrl: 'https://example.test' },
    {
      accommodationId: 'hotel',
      fetcher: async (input) => {
        const url = String(input);
        requests.push(url);
        if (url.endsWith('/api/authentication/otp/request')) return Response.json({ challengeId: 'otp-1' });
        if (url.endsWith('/api/authentication/otp/verify')) return Response.json(tokens);
        if (url.endsWith('/api/authentication/me'))
          return Response.json({
            type: 'OWNER',
            id: 'owner',
            accommodationId: null,
            email: 'owner@example.test',
            name: 'Owner',
            phone: null,
            roleCodes: ['OWNER'],
            permissionCodes: [],
            accommodationName: null,
            roomCode: null,
          });
        if (url.includes('/api/property/accommodations?'))
          return Response.json({
            items: [
              {
                id: 'hotel',
                ownerId: 'owner',
                name: 'Hotel',
                code: 'HOTEL',
                type: 'hotel',
                address: null,
                hotline: null,
                email: null,
                status: 'active',
                deletedAt: null,
                timeZone: 'Asia/Ho_Chi_Minh',
                pmsProfileId: 'StayFlow',
                createdAt: instant,
                updatedAt: instant,
              },
            ],
            page: 0,
            size: 100,
            hasNext: false,
          });
        if (url.endsWith('/api/authorization/accommodations/hotel/me')) return pendingAccess.promise;
        throw new Error(`Unexpected request: ${url}`);
      },
    },
  );
  await runtime.signIn.requestEmailOtp({ type: 'OWNER', email: 'owner@example.test', password: 'test-only' });
  const login = runtime.signIn.verifyEmailOtp('000042');
  await vi.waitFor(() => expect(requests.some((url) => url.endsWith('/hotel/me'))).toBe(true));
  expect(runtime.getTransition()).toBe('verify-email-otp');
  pendingAccess.resolve(
    Response.json({
      type: 'OWNER',
      id: 'owner',
      accommodationId: 'hotel',
      revision: null,
      roleCodes: ['OWNER'],
      permissionCodes: [],
      delegatablePermissionCodes: [],
    }),
  );
  await login;
  expect(runtime.getTransition()).toBeNull();
  expect(requests).toHaveLength(5);
  runtime.signIn.dispose();
  runtime.recovery.dispose();
  runtime.queryClient.clear();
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

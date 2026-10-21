import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createSessionStore } from '@repo/entities/session';
import { createHttpClient, createQueryClient } from '@repo/shared/api';
import { createCredentialRecovery, createRefreshSession } from '../index';

const baseUrl = 'https://example.invalid';
const tokens = {
  status: 'AUTHENTICATED' as const,
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  expiresAt: '2030-01-01T00:00:00Z',
  serverTime: '2029-12-31T23:45:00Z',
  tokenType: 'Bearer',
};
const rotated = (n: number) => ({ ...tokens, accessToken: `access-${n}`, refreshToken: `refresh-${n}` });
const rejection = (code = 'AUTHENTICATION_FAILED') => Response.json({ code }, { status: 401 });

/** The backend: `/private` accepts only the newest access token; `/refresh` rotates both tokens. */
/** `refresh` may answer the refresh route itself (a failure); returning nothing lets the backend rotate normally. */
function setup(options: { refresh?: () => Response | Promise<Response> | undefined } = {}) {
  // A device that slept: the monotonic clock stopped, so the store keeps believing the token is valid.
  const sessionStore = createSessionStore(() => 0);
  sessionStore.getState().establish(tokens);
  const queryClient = createQueryClient();
  let issued = 1;
  let valid = 'access-1';
  const held: (() => void)[] = [];
  let holdStale = false;
  const requests: { path: string; bearer: string | null }[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = new URL(String(input)).pathname;
    const bearer = new Headers(init?.headers).get('authorization');
    requests.push({ path, bearer });
    if (path.endsWith('/refresh')) {
      const custom = options.refresh?.();
      if (custom) return custom;
      issued += 1;
      valid = `access-${issued}`;
      return Response.json(rotated(issued));
    }
    const answer = () => (bearer === `Bearer ${valid}` ? Response.json({ value: 'ok' }) : rejection());
    if (holdStale && bearer !== `Bearer ${valid}`)
      return new Promise<Response>((resolve) => held.push(() => resolve(answer())));
    return answer();
  });
  const publicClient = createHttpClient({ baseUrl, fetcher });
  const refreshSession = createRefreshSession({ client: publicClient, sessionStore, queryClient });
  const recoverCredentials = createCredentialRecovery({ sessionStore, refresh: refreshSession.refresh });
  const client = createHttpClient({
    baseUrl,
    fetcher,
    getHeaders: (): Record<string, string> => {
      const token = sessionStore.getState().session?.accessToken;
      return token ? { Authorization: `Bearer ${token}` } : {};
    },
    recoverCredentials,
  });
  return {
    sessionStore,
    queryClient,
    client,
    publicClient,
    requests,
    fetcher,
    held,
    expireOnServer: () => {
      valid = 'revoked';
    },
    holdStaleAnswers: () => {
      holdStale = true;
    },
    releaseStaleAnswers: () => {
      holdStale = false;
    },
  };
}
const schema = z.object({ value: z.string() });
const refreshes = (requests: { path: string }[]) => requests.filter((request) => request.path.endsWith('/refresh'));

describe('credential recovery after the device slept', () => {
  it('renews the session when the server rejects a token the local clock still believes valid', async () => {
    const { client, sessionStore, requests, expireOnServer } = setup();
    expireOnServer();
    expect(sessionStore.accessRemainingMs()).toBeGreaterThan(30_000);
    expect(await client.request('/api/private', schema)).toEqual({ ok: true, data: { value: 'ok' } });
    expect(requests.map((request) => [request.path.split('/').pop(), request.bearer])).toEqual([
      ['private', 'Bearer access-1'],
      ['refresh', null],
      ['private', 'Bearer access-2'],
    ]);
    expect(sessionStore.getState().session?.accessToken).toBe('access-2');
  });

  it('shares one refresh between concurrent rejections and resends each request once', async () => {
    const { client, requests, expireOnServer } = setup();
    expireOnServer();
    const results = await Promise.all([1, 2, 3, 4].map((n) => client.request(`/api/private/${n}`, schema)));
    expect(results.every((result) => result.ok)).toBe(true);
    expect(refreshes(requests)).toHaveLength(1);
    expect(requests.filter((request) => request.path.includes('/private/'))).toHaveLength(8);
  });

  it('resends without another refresh when the rejection arrives after the credentials were renewed', async () => {
    const { client, requests, held, expireOnServer, holdStaleAnswers, releaseStaleAnswers } = setup();
    expireOnServer();
    holdStaleAnswers();
    // Both requests left with the old token; the server's answers reach the client one after the other.
    const first = client.request('/api/private/1', schema);
    const second = client.request('/api/private/2', schema);
    await vi.waitFor(() => expect(held).toHaveLength(2));
    releaseStaleAnswers();
    held[0]!();
    expect((await first).ok).toBe(true);
    held[1]!();
    expect((await second).ok).toBe(true);
    expect(refreshes(requests)).toHaveLength(1);
    expect(requests.at(-1)?.bearer).toBe('Bearer access-2');
  });

  it('sends the user to sign in when the refresh token is rejected, with no stale cache', async () => {
    const { client, sessionStore, queryClient, requests, expireOnServer } = setup({
      refresh: () => rejection('AUTHENTICATION_FAILED'),
    });
    queryClient.setQueryData(['private'], 'old');
    expireOnServer();
    expect(await client.request('/api/private', schema)).toMatchObject({ ok: false, error: { status: 401 } });
    expect(sessionStore.getState().session).toBeNull();
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
    expect(refreshes(requests)).toHaveLength(1);
    expect(requests.filter((request) => request.path.endsWith('/private'))).toHaveLength(1);
  });

  it('keeps the session when the refresh cannot reach the server, so the next attempt can recover', async () => {
    let offline = true;
    const { client, sessionStore, requests, expireOnServer } = setup({
      refresh: () => {
        if (offline) throw new TypeError('offline');
        return undefined;
      },
    });
    expireOnServer();
    expect(await client.request('/api/private', schema)).toMatchObject({ ok: false, error: { status: 401 } });
    expect(sessionStore.getState().session?.accessToken).toBe('access-1');
    offline = false;
    expect(await client.request('/api/private', schema)).toEqual({ ok: true, data: { value: 'ok' } });
    expect(refreshes(requests)).toHaveLength(2);
  });

  it('ends after one refresh when the resent request is rejected again', async () => {
    const { client, requests, fetcher } = setup({ refresh: () => Response.json(rotated(1)) });
    // The refresh hands back a token the server still rejects.
    fetcher.mockImplementation(async (input, init) => {
      const path = new URL(String(input)).pathname;
      requests.push({ path, bearer: new Headers(init?.headers).get('authorization') });
      return path.endsWith('/refresh') ? Response.json(rotated(5)) : rejection();
    });
    expect(await client.request('/api/private', schema)).toMatchObject({ ok: false, error: { status: 401 } });
    expect(refreshes(requests)).toHaveLength(1);
    expect(requests.filter((request) => request.path.endsWith('/private'))).toHaveLength(2);
  });

  it('never refreshes for a 401 a use case answers (a wrong one-time code)', async () => {
    const { client, requests, fetcher } = setup();
    fetcher.mockImplementation(async (input, init) => {
      requests.push({ path: new URL(String(input)).pathname, bearer: new Headers(init?.headers).get('authorization') });
      return rejection('STAFF_VERIFICATION_FAILED');
    });
    expect(await client.request('/api/private', schema, { method: 'POST' })).toMatchObject({
      ok: false,
      error: { status: 401, code: 'STAFF_VERIFICATION_FAILED' },
    });
    expect(requests).toHaveLength(1);
  });

  it('never refreshes for a public request, which carries no credentials', async () => {
    const { publicClient, requests, fetcher } = setup();
    fetcher.mockImplementation(async (input, init) => {
      requests.push({ path: new URL(String(input)).pathname, bearer: new Headers(init?.headers).get('authorization') });
      return rejection();
    });
    expect(await publicClient.request('/api/authentication/otp/verify', schema, { method: 'POST' })).toMatchObject({
      ok: false,
      error: { status: 401 },
    });
    expect(requests).toHaveLength(1);
  });

  it('never refreshes a guest credential', async () => {
    const { client, sessionStore, requests, expireOnServer } = setup();
    sessionStore.getState().establish(tokens, 'guest');
    expireOnServer();
    expect(await client.request('/api/private', schema)).toMatchObject({ ok: false, error: { status: 401 } });
    expect(refreshes(requests)).toHaveLength(0);
  });

  it('does not resend a request after the account changed during the refresh', async () => {
    let finishRefresh!: (response: Response) => void;
    const { client, sessionStore, requests, expireOnServer } = setup({
      refresh: () =>
        new Promise<Response>((resolve) => {
          finishRefresh = resolve;
        }),
    });
    expireOnServer();
    const pending = client.request('/api/private', schema);
    await vi.waitFor(() => expect(finishRefresh).toBeTypeOf('function'));
    sessionStore.getState().clear();
    sessionStore.getState().establish({ ...rotated(9), accessToken: 'other-account' });
    finishRefresh(Response.json(rotated(2)));
    expect(await pending).toMatchObject({ ok: false, error: { status: 401 } });
    expect(requests.filter((request) => request.path.endsWith('/private'))).toHaveLength(1);
    expect(sessionStore.getState().session?.accessToken).toBe('other-account');
  });

  it('never recurses through the refresh request itself', async () => {
    const { requests, publicClient, sessionStore, queryClient } = setup({ refresh: () => rejection() });
    const refreshing = createRefreshSession({ client: publicClient, sessionStore, queryClient });
    await expect(refreshing.refresh()).rejects.toThrow();
    expect(refreshes(requests)).toHaveLength(1);
  });
});

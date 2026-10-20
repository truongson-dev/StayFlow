import { describe, expect, it, vi } from 'vitest';
import { createSessionStore } from '@repo/entities/session';
import { createHttpClient, createQueryClient } from '@repo/shared/api';
import { createRefreshSession, RefreshSupersededError } from '../index';

const tokens = {
  status: 'AUTHENTICATED' as const,
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: '2030-01-01T00:00:00Z',
  serverTime: '2029-12-31T23:45:00Z',
  tokenType: 'Bearer',
};
const rotated = { ...tokens, accessToken: 'next-access', refreshToken: 'next-refresh' };
const response = (body: unknown) => new Response(JSON.stringify(body));
function setup(fetcher: typeof fetch) {
  const sessionStore = createSessionStore();
  sessionStore.getState().establish(tokens);
  const queryClient = createQueryClient();
  const client = createHttpClient({
    baseUrl: 'https://example.invalid',
    fetcher,
    getHeaders: () => ({ Authorization: 'Bearer expired-access-token' }),
  });
  return { sessionStore, queryClient, refreshSession: createRefreshSession({ client, sessionStore, queryClient }) };
}

describe('refresh lifecycle', () => {
  it('coalesces callers so a rotating token is submitted once and keeps the cache scope', async () => {
    let resolveResponse!: (value: Response) => void;
    const fetcher = vi.fn<typeof fetch>(
      () =>
        new Promise((resolve) => {
          resolveResponse = resolve;
        }),
    );
    const { refreshSession, sessionStore } = setup(fetcher);
    const scope = sessionStore.getState().scopeId;
    const first = refreshSession.refresh();
    const second = refreshSession.refresh();
    expect(first).toBe(second);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    resolveResponse(response(rotated));
    await first;
    expect(sessionStore.getState().session).toEqual(rotated);
    expect(sessionStore.getState().scopeId).toBe(scope);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ token: 'refresh' });
    // BE filter rejects expired bearer tokens even on the public refresh route.
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).has('authorization')).toBe(false);
  });
  it('cannot resurrect logout when refresh resolves later', async () => {
    let resolveResponse!: (value: Response) => void;
    const { refreshSession, sessionStore } = setup(
      () =>
        new Promise((resolve) => {
          resolveResponse = resolve;
        }),
    );
    const pending = refreshSession.refresh();
    const rejected = expect(pending).rejects.toBeInstanceOf(RefreshSupersededError);
    await vi.waitFor(() => expect(resolveResponse).toBeTypeOf('function'));
    sessionStore.getState().clear();
    resolveResponse(response(rotated));
    await rejected;
    expect(sessionStore.getState().session).toBeNull();
  });
  it('clears a rejected session and private cache on 401', async () => {
    const { refreshSession, sessionStore, queryClient } = setup(async () => new Response('{}', { status: 401 }));
    queryClient.setQueryData(['private'], 'old');
    await expect(refreshSession.refresh()).rejects.toThrow();
    expect(sessionStore.getState().session).toBeNull();
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
  });
  it('does not clear a newer identity when an old refresh returns 401', async () => {
    let resolveResponse!: (value: Response) => void;
    const { refreshSession, sessionStore, queryClient } = setup(
      () =>
        new Promise((resolve) => {
          resolveResponse = resolve;
        }),
    );
    const request = refreshSession.refresh();
    const rejected = expect(request).rejects.toBeInstanceOf(RefreshSupersededError);
    await vi.waitFor(() => expect(resolveResponse).toBeTypeOf('function'));
    sessionStore.getState().establish(rotated);
    queryClient.setQueryData(['new-private'], 'new');
    resolveResponse(new Response('{}', { status: 401 }));
    await rejected;
    expect(sessionStore.getState().session).toEqual(rotated);
    expect(queryClient.getQueryData(['new-private'])).toBe('new');
  });
  it('does not retry a network failure or erase the session', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => {
      throw new TypeError('offline');
    });
    const { refreshSession, sessionStore } = setup(fetcher);
    await expect(refreshSession.refresh()).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(sessionStore.getState().session).toEqual(tokens);
  });
});
it('never refreshes a guest even when a caller supplies a refresh token incorrectly', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const { refreshSession, sessionStore } = setup(fetcher);
  sessionStore.getState().establish(tokens, 'guest');
  await expect(refreshSession.refresh()).rejects.toThrow('No refreshable session');
  expect(fetcher).not.toHaveBeenCalled();
});

it('renews access timing from request-start elapsed time while preserving a single refresh owner', async () => {
  let elapsed = 0;
  const sessionStore = createSessionStore(() => elapsed);
  sessionStore.getState().establish(tokens);
  const scope = sessionStore.getState().scopeId;
  const fetcher = vi.fn<typeof fetch>(async () => {
    elapsed += 5000;
    return response(rotated);
  });
  const refresh = createRefreshSession({
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    sessionStore,
    queryClient: createQueryClient(),
  });
  const first = refresh.refresh();
  const second = refresh.refresh();
  expect(first).toBe(second);
  await first;
  expect(fetcher).toHaveBeenCalledOnce();
  expect(sessionStore.accessRemainingMs()).toBe(895_000);
  expect(sessionStore.getState().scopeId).toBe(scope);
});

it('clears a consumed refresh token and private cache when the response lacks serverTime', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ ...rotated, serverTime: undefined }));
  const { refreshSession, sessionStore, queryClient } = setup(fetcher);
  queryClient.setQueryData(['private'], 'old');
  await expect(refreshSession.refresh()).rejects.toMatchObject({ error: { kind: 'validation' } });
  expect(sessionStore.getState().session).toBeNull();
  expect(queryClient.getQueryData(['private'])).toBeUndefined();
  await expect(refreshSession.refresh()).rejects.toThrow('No refreshable session');
  expect(fetcher).toHaveBeenCalledOnce();
});

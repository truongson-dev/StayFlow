import { describe, expect, it, vi } from 'vitest';
import { createSessionStore } from '@repo/entities/session';
import { createHttpClient, createQueryClient } from '@repo/shared/api';
import { createSignOut } from '../index';

const tokens = {
  serverTime: '2026-09-08T22:45:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'old-access',
  refreshToken: 'refresh',
  expiresAt: '2030-01-01T00:00:00Z',
  tokenType: 'Bearer',
};
function setup(fetcher: typeof fetch) {
  const sessionStore = createSessionStore();
  sessionStore.getState().establish(tokens);
  const queryClient = createQueryClient();
  const client = createHttpClient({
    baseUrl: 'https://example.invalid',
    fetcher,
    getHeaders: () => ({ Authorization: `Bearer ${sessionStore.getState().session?.accessToken ?? ''}` }),
  });
  return { sessionStore, queryClient, signOut: createSignOut({ client, sessionStore, queryClient }) };
}

describe('sign-out lifecycle', () => {
  it('clears locally before network completes and revokes only the captured token', async () => {
    let resolveResponse!: (value: Response) => void;
    const fetcher = vi.fn<typeof fetch>(
      () =>
        new Promise((resolve) => {
          resolveResponse = resolve;
        }),
    );
    const { signOut, sessionStore, queryClient } = setup(fetcher);
    queryClient.setQueryData(['private'], 'old');
    const pending = signOut.signOut();
    expect(sessionStore.getState().session).toBeNull();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
    sessionStore.getState().establish({ ...tokens, accessToken: 'new-access' });
    resolveResponse(new Response(null, { status: 204 }));
    await pending;
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer old-access');
    expect(sessionStore.getState().session?.accessToken).toBe('new-access');
  });
  it('stays logged out if backend revocation fails', async () => {
    const { signOut, sessionStore, queryClient } = setup(async () => {
      throw new TypeError('offline');
    });
    queryClient.setQueryData(['private'], 'old');
    await expect(signOut.signOut()).rejects.toThrow();
    expect(sessionStore.getState().session).toBeNull();
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
  });
  it('cancels an in-flight private query and prevents its late data from reappearing', async () => {
    const { signOut, queryClient } = setup(async () => new Response(null, { status: 204 }));
    let resolveQuery!: (value: string) => void;
    let aborted = false;
    const query = queryClient
      .fetchQuery({
        queryKey: ['private'],
        queryFn: ({ signal }) => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
          return new Promise<string>((resolve) => {
            resolveQuery = resolve;
          });
        },
      })
      .catch(() => undefined);
    await signOut.signOut();
    resolveQuery('late-private-data');
    await query;
    expect(aborted).toBe(true);
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
  });
});
it('never sends a guest credential to human sign-out', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const { signOut, sessionStore } = setup(fetcher);
  sessionStore.getState().establish({ ...tokens, refreshToken: null }, 'guest');
  await expect(signOut.signOut()).rejects.toThrow('leave locally');
  expect(fetcher).not.toHaveBeenCalled();
  expect(sessionStore.getState().credentialKind).toBe('guest');
});

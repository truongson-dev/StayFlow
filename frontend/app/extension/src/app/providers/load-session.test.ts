import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { identityQueryOptions } from '@repo/entities/session';
import { myAccessQueryOptions } from '@repo/entities/access';
import { loadSession } from './load-session';

const scope = 'session-1';
const identityOf = (type: string, accommodationId: string | null = null) => ({
  type,
  id: 'account',
  accommodationId,
  email: 'account@example.test',
  name: 'Account',
  accommodationName: null,
  roomCode: null,
  roleCodes: [],
  permissionCodes: [],
});
const access = (accommodationId: string) => ({
  type: 'STAFF',
  id: 'account',
  accommodationId,
  revision: 1,
  roleCodes: [],
  permissionCodes: [],
  delegatablePermissionCodes: [],
});

function setup(routes: Record<string, unknown>, failing: string[] = []) {
  const started: string[] = [];
  let releaseIdentity = () => {};
  const gate = new Promise<void>((done) => {
    releaseIdentity = done;
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = createHttpClient({
    baseUrl: 'https://fixture.invalid',
    fetcher: async (url) => {
      const path = new URL(String(url)).pathname;
      started.push(path);
      if (path === '/api/authentication/me') await gate;
      if (failing.includes(path)) return Response.json({ code: 'SERVICE_UNAVAILABLE' }, { status: 503 });
      return routes[path] === undefined
        ? Response.json({ code: 'NOT_FOUND' }, { status: 404 })
        : Response.json(routes[path]);
    },
  });
  const source = { queryClient, client, sessionScope: scope, ownerAccommodationId: 'hotel-config' };
  return { source, started, releaseIdentity };
}
const flush = () => new Promise((done) => setTimeout(done, 0));

describe('loadSession', () => {
  it('loads the configured hotel rights for an Owner beside the account', async () => {
    const { source, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('OWNER'),
      '/api/authorization/accommodations/hotel-config/me': access('hotel-config'),
    });
    const loading = loadSession(source, 'OWNER');
    await flush();
    expect(started).toEqual(['/api/authentication/me', '/api/authorization/accommodations/hotel-config/me']);
    releaseIdentity();
    await loading;
    expect(source.queryClient.getQueryData(identityQueryOptions(source.client, scope).queryKey)?.type).toBe('OWNER');
    expect(
      source.queryClient.getQueryData(myAccessQueryOptions(source.client, scope, 'hotel-config').queryKey),
    ).toBeDefined();
    expect(started).toHaveLength(2);
  });

  it('loads the assigned hotel rights for Staff after the account', async () => {
    const { source, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('STAFF', 'hotel-a'),
      '/api/authorization/accommodations/hotel-a/me': access('hotel-a'),
    });
    releaseIdentity();
    await loadSession(source, 'STAFF');
    expect(started).toEqual(['/api/authentication/me', '/api/authorization/accommodations/hotel-a/me']);
  });

  it('rejects when the account or its rights fail', async () => {
    const account = setup({}, ['/api/authentication/me']);
    account.releaseIdentity();
    await expect(loadSession(account.source, 'STAFF')).rejects.toThrow();
    const rights = setup({ '/api/authentication/me': identityOf('STAFF', 'hotel-a') }, [
      '/api/authorization/accommodations/hotel-a/me',
    ]);
    rights.releaseIdentity();
    await expect(loadSession(rights.source, 'STAFF')).rejects.toThrow();
  });
});

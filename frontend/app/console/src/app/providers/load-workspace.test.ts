import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { identityQueryOptions } from '@repo/entities/session';
import { myAdminAccessQueryOptions } from '@repo/entities/admin-access';
import { myAccessQueryOptions } from '@repo/entities/access';
import { accommodationCollectionQueryOptions, accommodationQueryOptions } from '@repo/entities/property';
import { loadWorkspace } from './load-workspace';

const scope = 'session-1';
const now = '2026-10-29T00:00:00Z';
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
const hotel = {
  id: 'hotel-1',
  ownerId: 'owner',
  agencyId: null,
  name: 'Khách sạn Hoa Sen',
  code: 'HS-001',
  type: 'hotel',
  address: null,
  hotline: null,
  email: null,
  status: 'active',
  deletedAt: null,
  timeZone: 'Asia/Ho_Chi_Minh',
  pmsProfileId: 'StayFlow',
  owner: { name: 'Chủ khách sạn', email: 'owner@example.test', phone: null, active: true },
  createdAt: now,
  updatedAt: now,
};
const hotelAccess = (permissionCodes: string[] = []) => ({
  type: 'STAFF',
  id: 'account',
  accommodationId: 'hotel-1',
  revision: 1,
  roleCodes: [],
  permissionCodes,
  delegatablePermissionCodes: [],
});
const adminAccess = {
  accountId: 'account',
  identityId: 'account',
  type: 'ADMIN',
  email: 'account@example.test',
  name: 'Account',
  active: true,
  revision: 0,
  permissionCodes: [],
};

/** Each response waits until the test releases the account, so the log shows what started beside it. */
function setup(routes: Record<string, unknown>, failing: string[] = []) {
  const started: string[] = [];
  let releaseIdentity = () => {};
  const identityGate = new Promise<void>((done) => {
    releaseIdentity = done;
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = createHttpClient({
    baseUrl: 'https://fixture.invalid',
    fetcher: async (url) => {
      const path = new URL(String(url)).pathname;
      started.push(path);
      if (path === '/api/authentication/me') await identityGate;
      if (failing.includes(path)) return Response.json({ code: 'SERVICE_UNAVAILABLE' }, { status: 503 });
      const body = routes[path];
      if (body instanceof Response) return body;
      return body === undefined ? Response.json({ code: 'NOT_FOUND' }, { status: 404 }) : Response.json(body);
    },
  });
  return { queryClient, client, started, releaseIdentity };
}
const flush = () => new Promise((done) => setTimeout(done, 0));
const at = (
  { queryClient, client }: Pick<ReturnType<typeof setup>, 'queryClient' | 'client'>,
  route = '/',
  clock = () => 0,
) => {
  const url = new URL(route, 'https://console.test');
  return { queryClient, client, sessionScope: scope, now: clock, pathname: url.pathname, search: url.searchParams };
};
const shiftPath = '/api/staff/accommodations/hotel-1/work-shifts/current';
const noShift = { shift: null, serverTime: now, durationOptions: [8] };
const onShift = {
  shift: {
    id: 'shift-1',
    staffId: 'account',
    accommodationId: 'hotel-1',
    startedAt: now,
    expectedEndAt: '2026-10-29T08:00:00Z',
    endedAt: null,
  },
  serverTime: now,
  durationOptions: [8],
};

describe('loadWorkspace', () => {
  it.each(['ADMIN', 'AGENCY'])('loads %s platform rights beside the account and caches both', async (type) => {
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf(type),
      '/api/authorization/admin/me': { ...adminAccess, type },
    });
    const loading = loadWorkspace(at({ queryClient, client }), type);
    await flush();
    expect(started).toEqual(['/api/authentication/me', '/api/authorization/admin/me']);
    releaseIdentity();
    await loading;
    expect(queryClient.getQueryData(identityQueryOptions(client, scope).queryKey)?.type).toBe(type);
    expect(queryClient.getQueryData(myAdminAccessQueryOptions(client, scope).queryKey)?.type).toBe(type);
    expect(started).toHaveLength(2);
  });

  it('loads an Owner hotel list beside the account, then the first hotel rights', async () => {
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('OWNER'),
      '/api/property/accommodations': { items: [hotel], page: 0, size: 100, hasNext: false },
      '/api/authorization/accommodations/hotel-1/me': hotelAccess(),
    });
    const loading = loadWorkspace(at({ queryClient, client }), 'OWNER');
    await flush();
    expect(started.slice(0, 2)).toEqual(['/api/authentication/me', '/api/property/accommodations']);
    releaseIdentity();
    await loading;
    expect(queryClient.getQueryData(accommodationCollectionQueryOptions(client, scope).queryKey)).toHaveLength(1);
    expect(queryClient.getQueryData(myAccessQueryOptions(client, scope, 'hotel-1').queryKey)).toBeDefined();
  });

  it('loads Staff rights for the assigned hotel and the hotel when it is readable', async () => {
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('STAFF', 'hotel-1'),
      '/api/authorization/accommodations/hotel-1/me': hotelAccess(['property.accommodation.read']),
      [shiftPath]: noShift,
      '/api/property/accommodations/hotel-1': hotel,
    });
    releaseIdentity();
    await loadWorkspace(at({ queryClient, client }), 'STAFF');
    expect(started).toEqual([
      '/api/authentication/me',
      '/api/authorization/accommodations/hotel-1/me',
      shiftPath,
      '/api/property/accommodations/hotel-1',
    ]);
    expect(queryClient.getQueryData(accommodationQueryOptions(client, scope, 'hotel-1').queryKey)?.id).toBe('hotel-1');
  });

  it('skips the Staff hotel record when the rights cannot read it', async () => {
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('STAFF', 'hotel-1'),
      '/api/authorization/accommodations/hotel-1/me': hotelAccess(),
      [shiftPath]: noShift,
    });
    releaseIdentity();
    await loadWorkspace(at({ queryClient, client }), 'STAFF');
    expect(started).not.toContain('/api/property/accommodations/hotel-1');
  });

  it('opens for a Staff whose hotel has no usable plan, which refuses the work shift read', async () => {
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('STAFF', 'hotel-1'),
      '/api/authorization/accommodations/hotel-1/me': { ...hotelAccess(), subscriptionState: 'SUBSCRIPTION_EXPIRED' },
      [shiftPath]: Response.json({ code: 'SUBSCRIPTION_EXPIRED' }, { status: 403 }),
    });
    releaseIdentity();
    await loadWorkspace(at({ queryClient, client }), 'STAFF');
    expect(queryClient.getQueryData(myAccessQueryOptions(client, scope, 'hotel-1').queryKey)?.subscriptionState).toBe(
      'SUBSCRIPTION_EXPIRED',
    );
    expect(started).not.toContain('/api/property/accommodations/hotel-1');
  });

  it('still rejects when the work shift read fails for any other reason', async () => {
    const { queryClient, client, releaseIdentity } = setup(
      {
        '/api/authentication/me': identityOf('STAFF', 'hotel-1'),
        '/api/authorization/accommodations/hotel-1/me': hotelAccess(),
      },
      [shiftPath],
    );
    releaseIdentity();
    await expect(loadWorkspace(at({ queryClient, client }), 'STAFF')).rejects.toThrow();
  });

  it.each([
    ['off duty', noShift, false],
    ['on duty', onShift, true],
  ])('reads a duty-only hotel right as the Workspace does %s', async (_, shift, reads) => {
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('STAFF', 'hotel-1'),
      '/api/authorization/accommodations/hotel-1/me': {
        ...hotelAccess(['property.accommodation.read']),
        requiresWorkShiftCodes: ['property.accommodation.read'],
      },
      [shiftPath]: shift,
      '/api/property/accommodations/hotel-1': hotel,
    });
    releaseIdentity();
    await loadWorkspace(at({ queryClient, client }), 'STAFF');
    expect(started.includes('/api/property/accommodations/hotel-1')).toBe(reads);
  });

  it('loads the rights of the hotel an Owner link opens, never another hotel', async () => {
    const second = { ...hotel, id: 'hotel-2', code: 'HS-002' };
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('OWNER'),
      '/api/property/accommodations': { items: [hotel, second], page: 0, size: 100, hasNext: false },
      '/api/authorization/accommodations/hotel-2/me': { ...hotelAccess(), type: 'OWNER', accommodationId: 'hotel-2' },
    });
    releaseIdentity();
    await loadWorkspace(at({ queryClient, client }, '/hotel/bookings?accommodationId=hotel-2'), 'OWNER');
    expect(started).toContain('/api/authorization/accommodations/hotel-2/me');
    expect(started).not.toContain('/api/authorization/accommodations/hotel-1/me');
  });

  it('follows the account type when it differs from the requested one', async () => {
    const { queryClient, client, started, releaseIdentity } = setup({
      '/api/authentication/me': identityOf('ADMIN'),
      '/api/authorization/admin/me': adminAccess,
      '/api/property/accommodations': { items: [], page: 0, size: 100, hasNext: false },
    });
    releaseIdentity();
    await loadWorkspace(at({ queryClient, client }), 'OWNER');
    expect(started).toContain('/api/authorization/admin/me');
  });

  it('rejects when the account or its rights fail, so the caller can stop waiting', async () => {
    const account = setup({}, ['/api/authentication/me']);
    account.releaseIdentity();
    await expect(loadWorkspace(at(account), 'ADMIN')).rejects.toThrow();
    const rights = setup({ '/api/authentication/me': identityOf('ADMIN') }, ['/api/authorization/admin/me']);
    rights.releaseIdentity();
    await expect(loadWorkspace(at(rights), 'ADMIN')).rejects.toThrow();
  });
});

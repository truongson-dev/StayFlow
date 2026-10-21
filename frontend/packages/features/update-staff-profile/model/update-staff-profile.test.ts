import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { staffKeys } from '@repo/entities/staff';
import { taskKeys } from '@repo/entities/task';
import { createHttpClient } from '@repo/shared/api';
import { updateStaffProfileMutationOptions } from './update-staff-profile';

const staff = {
  id: 'target',
  accommodationId: 'a',
  email: 'staff@example.com',
  name: 'Staff',
  phone: null,
  active: true,
  createdAt: '2026-09-08T00:00:00Z',
  updatedAt: '2026-09-08T00:00:00Z',
};
const input = { staffId: 'target', name: ' Updated ', email: ' staff@example.com ', phone: ' ' };
function setup(
  fetcher: typeof fetch = async () => Response.json(staff),
  actorStaffId = 'actor',
  actorEmail = 'staff@example.com',
) {
  const queryClient = new QueryClient();
  const onSessionRevoked = vi.fn();
  let scope: string | null = 's';
  const options = updateStaffProfileMutationOptions({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'a',
    actorStaffId,
    actorEmail,
    getSessionScope: () => scope,
    onSessionRevoked,
  });
  return {
    queryClient,
    onSessionRevoked,
    changeScope: (next: string | null) => {
      scope = next;
    },
    execute: (value: import('./update-staff-profile').UpdateStaffProfileInput = input) =>
      queryClient.getMutationCache().build(queryClient, options).execute(value),
  };
}

it('normalizes optional phone and updates only staff and eligibility caches in the current scope', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(staff));
  const test = setup(fetcher);
  const affected = [
    staffKeys.list('s', 'a'),
    staffKeys.profile('s', 'a', 'target'),
    [...staffKeys.scope('s', 'a'), 'owner-names'],
    taskKeys.eligibleStaff('s', 'a', 'task'),
  ];
  const retained = [
    staffKeys.list('other-session', 'a'),
    staffKeys.list('s', 'other-hotel'),
    taskKeys.detail('s', 'a', 'task'),
  ];
  for (const key of [...affected, ...retained]) test.queryClient.setQueryData(key, {});
  await test.execute();
  expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.example/api/staff/accommodations/a/staff/target');
  expect(fetcher.mock.calls[0]?.[1]?.method).toBe('PUT');
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    name: 'Updated',
    email: 'staff@example.com',
    phone: null,
  });
  for (const key of affected) expect(test.queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  for (const key of retained) expect(test.queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  expect(test.onSessionRevoked).not.toHaveBeenCalled();
  test.queryClient.clear();
});

it.each([400, 401, 403, 404, 409])('preserves draft caches and local session when PUT returns %i', async (status) => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 'REJECTED' }, { status }));
  const test = setup(fetcher, 'target');
  const key = staffKeys.profile('s', 'a', 'target');
  test.queryClient.setQueryData(key, staff);
  await expect(test.execute()).rejects.toMatchObject({ error: { status } });
  expect(test.queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  expect(test.onSessionRevoked).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledTimes(1);
  test.queryClient.clear();
});

it.each(['staff@example.com', 'STAFF@example.com', 'new@example.com'])(
  'only a confirmed normalized self email change ends the session (%s)',
  async (email) => {
    const test = setup(async () => Response.json({ ...staff, email }), 'target');
    await test.execute({ ...input, email });
    expect(test.onSessionRevoked).toHaveBeenCalledTimes(email === 'new@example.com' ? 1 : 0);
    test.queryClient.clear();
  },
);

it('rejects invalid input before issuing a write', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const test = setup(fetcher);
  await expect(test.execute({ ...input, name: '  ' })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  test.queryClient.clear();
});

it('rejects an expired scope before a write and after an in-flight result without clearing the new session', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const test = setup(fetcher, 'target');
  test.changeScope('new');
  await expect(test.execute()).rejects.toThrow('Session changed');
  expect(fetcher).not.toHaveBeenCalled();
  test.changeScope('s');
  fetcher.mockImplementation(async () => {
    test.changeScope('new');
    return Response.json({ ...staff, email: 'new@example.com' });
  });
  await expect(test.execute()).rejects.toThrow('Session changed');
  expect(test.onSessionRevoked).not.toHaveBeenCalled();
  test.queryClient.clear();
});

it('saves a legacy email unchanged without sending the form baseline to the API or revoking the session', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...staff, email: 'legacy@hotel.123' }));
  const test = setup(fetcher, 'target', 'legacy@hotel.123');
  await test.execute({ ...input, email: ' LEGACY@HOTEL.123 ', originalEmail: 'legacy@hotel.123' });
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    name: 'Updated',
    email: 'LEGACY@HOTEL.123',
    phone: null,
  });
  expect(test.onSessionRevoked).not.toHaveBeenCalled();
  test.queryClient.clear();
});

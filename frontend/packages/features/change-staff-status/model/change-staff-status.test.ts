import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { staffKeys } from '@repo/entities/staff';
import { taskKeys } from '@repo/entities/task';
import { changeStaffStatusMutationOptions } from './change-staff-status';
const staff = {
  id: 'target',
  accommodationId: 'a',
  email: 'staff@example.com',
  name: 'Staff',
  phone: null,
  active: false,
  createdAt: '2026-09-08T00:00:00Z',
  updatedAt: '2026-09-08T00:00:00Z',
};
it('disable refreshes eligibility/list but keeps unrelated task cache and actor session', async () => {
  const queryClient = new QueryClient();
  const onSessionRevoked = vi.fn();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(staff)));
  const options = changeStaffStatusMutationOptions({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'a',
    actorStaffId: 'actor',
    getSessionScope: () => 's',
    onSessionRevoked,
  });
  const list = staffKeys.list('s', 'a');
  const eligible = taskKeys.eligibleStaff('s', 'a', 't');
  const task = taskKeys.detail('s', 'a', 't');
  for (const key of [list, eligible, task]) queryClient.setQueryData(key, {});
  await queryClient.getMutationCache().build(queryClient, options).execute({ staffId: 'target', active: false });
  expect(queryClient.getQueryState(list)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(eligible)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(task)?.isInvalidated).toBe(false);
  expect(onSessionRevoked).not.toHaveBeenCalled();
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ active: false });
  queryClient.clear();
});
it.each([true, false])('only confirmed self-disable clears session (active=%s)', async (active) => {
  const queryClient = new QueryClient();
  const onSessionRevoked = vi.fn();
  const options = changeStaffStatusMutationOptions({
    client: createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async () => new Response(JSON.stringify({ ...staff, active })),
    }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'a',
    actorStaffId: 'target',
    getSessionScope: () => 's',
    onSessionRevoked,
  });
  await queryClient.getMutationCache().build(queryClient, options).execute({ staffId: 'target', active });
  expect(onSessionRevoked).toHaveBeenCalledTimes(active ? 0 : 1);
  queryClient.clear();
});

it.each([401, 409, 422])('self-disable failure %i does not clear session or mutate cached staff', async (status) => {
  const queryClient = new QueryClient();
  const onSessionRevoked = vi.fn();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => new Response('{"code":"REJECTED","message":"Rejected"}', { status }));
  const key = staffKeys.list('s', 'a');
  queryClient.setQueryData(key, [staff]);
  const options = changeStaffStatusMutationOptions({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'a',
    actorStaffId: 'target',
    getSessionScope: () => 's',
    onSessionRevoked,
  });
  await expect(
    queryClient.getMutationCache().build(queryClient, options).execute({ staffId: 'target', active: false }),
  ).rejects.toMatchObject({ error: { status } });
  expect(onSessionRevoked).not.toHaveBeenCalled();
  expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(1);
  queryClient.clear();
});

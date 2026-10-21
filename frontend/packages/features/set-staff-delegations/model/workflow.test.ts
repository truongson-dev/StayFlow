import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { sessionKeys } from '@repo/entities/session';
import { accessKeys } from '@repo/entities/access';
import { createSetStaffDelegations, inputSchema } from '../index';

const access = {
  staffId: 'target',
  accommodationId: 'hotel',
  revision: 3,
  roleCodes: [],
  permissionCodes: [],
  delegatablePermissionCodes: [],
};
const initial = { sessionScope: 's1', accommodationId: 'hotel', actorId: 'owner', actorType: 'OWNER' };
function setup(handler?: (path: string) => Response | Promise<Response>) {
  let context: typeof initial | null = { ...initial };
  const calls: { path: string; method: string | undefined; body: unknown }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url, init) => {
      const path = new URL(String(url)).pathname;
      calls.push({
        path,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      return handler?.(path) ?? Response.json(access);
    },
  });
  const queryClient = new QueryClient();
  const flow = createSetStaffDelegations({ client, queryClient, staffId: 'target', getContext: () => context });
  return {
    flow,
    calls,
    queryClient,
    setContext: (next: typeof initial | null) => {
      context = next;
    },
  };
}
describe('set-staff-delegations direct authorization', () => {
  const input = { delegatablePermissionCodes: ['task.read'], expectedRevision: 2 };
  it('sends one revision-bound mutation without OTP', async () => {
    const { flow, calls } = setup();
    await flow.submit(input);
    expect(calls).toEqual([
      { path: '/api/authorization/accommodations/hotel/staff/target/delegations', method: 'PUT', body: input },
    ]);
  });
  it('rejects blank codes and unsafe revisions before transport', async () => {
    const { flow, calls } = setup();
    for (const invalid of [
      { delegatablePermissionCodes: [' '], expectedRevision: 0 },
      { delegatablePermissionCodes: [], expectedRevision: -1 },
      { delegatablePermissionCodes: [], expectedRevision: Number.MAX_SAFE_INTEGER + 1 },
    ]) {
      expect(inputSchema.safeParse(invalid).success).toBe(false);
      await expect(flow.submit(invalid)).rejects.toThrow();
    }
    expect(calls).toHaveLength(0);
    expect(inputSchema.safeParse({ delegatablePermissionCodes: [], expectedRevision: 0 }).success).toBe(true);
  });
  it.each(['sessionScope', 'accommodationId', 'actorId'])('blocks a changed %s before transport', async (field) => {
    const { flow, calls, setContext } = setup();
    setContext({ ...initial, [field]: 'other' });
    await expect(flow.submit(input)).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
  it('409 rereads access without replaying the write', async () => {
    const { flow, calls } = setup((path) =>
      path.endsWith('/delegations')
        ? Response.json({ code: 'STAFF_ACCESS_REVISION_CONFLICT' }, { status: 409 })
        : Response.json(access),
    );
    await expect(flow.submit(input)).rejects.toMatchObject({
      error: { status: 409, code: 'STAFF_ACCESS_REVISION_CONFLICT' },
    });
    expect(calls.map((call) => call.method)).toEqual(['PUT', 'GET']);
  });
  it.each([401, 403, 422, 429])('preserves HTTP %s and never retries writes', async (status) => {
    const { flow, calls } = setup(() => Response.json({ code: 'REJECTED' }, { status }));
    await expect(flow.submit(input)).rejects.toMatchObject({ error: { status } });
    expect(calls).toHaveLength(1);
  });
  it.each(['scope', 'reset'])('rejects a late response after %s without invalidating caches', async (reason) => {
    let complete: ((response: Response) => void) | undefined;
    const { flow, queryClient, setContext } = setup(
      () =>
        new Promise<Response>((resolve) => {
          complete = resolve;
        }),
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const pending = flow.submit(input);
    const rejected = expect(pending).rejects.toThrow();
    await vi.waitFor(() => expect(complete).toBeDefined());
    if (reason === 'scope') setContext(null);
    else flow.reset();
    complete?.(Response.json(access));
    await rejected;
    expect(invalidate).not.toHaveBeenCalled();
  });
  it('invalidates target and accommodation history', async () => {
    const { flow, queryClient } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await flow.submit(input);
    expect(invalidate.mock.calls.map(([arg]) => arg?.queryKey)).toEqual([
      accessKeys.staff('s1', 'hotel', 'target'),
      accessKeys.history('s1', 'hotel'),
    ]);
  });
  it('own access refreshes identity and invokes application cache composition', async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const onOwnAccessChanged = vi.fn();
    const flow = createSetStaffDelegations({
      client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher: async () => Response.json(access) }),
      queryClient,
      staffId: 'target',
      getContext: () => ({ ...initial, actorType: 'STAFF', actorId: 'target' }),
      onOwnAccessChanged,
    });
    await flow.submit(input);
    expect(invalidate.mock.calls.map(([arg]) => arg?.queryKey)).toContainEqual(sessionKeys.identity('s1'));
    expect(onOwnAccessChanged).toHaveBeenCalledOnce();
  });
  it('does not construct guest actions', () => {
    expect(() =>
      createSetStaffDelegations({
        client: createHttpClient({ baseUrl: 'https://test.invalid' }),
        queryClient: new QueryClient(),
        staffId: 'target',
        getContext: () => ({ ...initial, actorType: 'GUEST' }),
      }),
    ).toThrow();
  });
});

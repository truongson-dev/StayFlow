import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { createStaffAccessFlows } from './staff-access-flows';

const initial = { sessionScope: 'session-1', accommodationId: 'hotel-1', actorId: 'owner', actorType: 'OWNER' };
const input = { permissionCodes: ['task.task.read'], expectedRevision: 2 };
function setup(
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = async () => Response.json({ challengeId: 'proof' }),
) {
  let context: typeof initial | null = initial;
  const fetch = vi.fn(fetcher);
  const queryClient = new QueryClient();
  const controller = createStaffAccessFlows({
    client: createHttpClient({ baseUrl: 'https://fixture.invalid', fetcher: (url, init) => fetch(String(url), init) }),
    queryClient,
    staffId: 'target',
    getContext: () => context,
  });
  return {
    flows: controller.flows,
    dispose: controller.dispose,
    fetch,
    queryClient,
    setContext: (next: typeof initial | null) => {
      context = next;
    },
  };
}

it('closing the editor prevents all further access writes', async () => {
  const { flows, dispose, fetch } = setup();
  dispose();
  await expect(flows.grant.submit(input)).rejects.toThrow();
  await expect(flows.revoke.submit(input)).rejects.toThrow();
  await expect(flows.roles.submit({ roleCodes: ['manager'], expectedRevision: 2 })).rejects.toThrow();
  await expect(
    flows.delegations.submit({ delegatablePermissionCodes: ['task.task.read'], expectedRevision: 2 }),
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it.each(['hotel', 'session', 'sign-out'])('rejects an old editor after %s changes', async (change) => {
  const { flows, dispose, fetch, setContext } = setup();
  setContext(
    change === 'hotel'
      ? { ...initial, accommodationId: 'hotel-2' }
      : change === 'session'
        ? { ...initial, sessionScope: 'session-2' }
        : null,
  );
  await expect(flows.grant.submit(input)).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  dispose();
});

it('aborts an in-flight editor request and ignores its late result', async () => {
  let finish: ((response: Response) => void) | undefined;
  let signal: AbortSignal | null | undefined;
  const { flows, dispose, queryClient } = setup(async (_url, init) => {
    signal = init?.signal;
    return new Promise<Response>((resolve) => {
      finish = resolve;
    });
  });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const request = flows.grant.submit(input);
  const rejected = expect(request).rejects.toThrow();
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  dispose();
  expect(signal?.aborted).toBe(true);
  finish?.(Response.json({ challengeId: 'late' }));
  await rejected;
  expect(invalidate).not.toHaveBeenCalled();
});

import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { staffKeys } from '@repo/entities/staff';
import { stopWorkShiftMutationOptions } from './stop-work-shift';
const shift = {
  id: 'shift',
  staffId: 's',
  accommodationId: 'a',
  startedAt: '2026-09-08T00:00:00Z',
  expectedEndAt: '2026-09-08T08:00:00Z',
  endedAt: '2026-09-08T04:00:00Z',
};
it('keeps the cached shift on network failure and allows an explicit retry after reconnecting', async () => {
  const queryClient = new QueryClient();
  const key = staffKeys.myShift('scope', 'a');
  const current = { shift: { ...shift, endedAt: null } };
  queryClient.setQueryData(key, current);
  const onShiftEnded = vi.fn();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockResolvedValueOnce(Response.json(shift));
  const options = stopWorkShiftMutationOptions({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    queryClient,
    sessionScope: 'scope',
    accommodationId: 'a',
    getSessionScope: () => 'scope',
    onShiftEnded,
  });
  try {
    await expect(queryClient.getMutationCache().build(queryClient, options).execute(undefined)).rejects.toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(onShiftEnded).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(key)).toEqual(current);
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    await expect(queryClient.getMutationCache().build(queryClient, options).execute(undefined)).resolves.toEqual(shift);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(onShiftEnded).toHaveBeenCalledOnce();
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  } finally {
    queryClient.clear();
  }
});
it.each([200, 401, 409, 422])(
  'stop-shift uses actual response and only disposes duty resources on success %i',
  async (status) => {
    const queryClient = new QueryClient();
    const onShiftEnded = vi.fn();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify(status === 200 ? shift : { code: 'REJECTED', message: 'Rejected' }), { status }),
      );
    const options = stopWorkShiftMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 'scope',
      accommodationId: 'a',
      getSessionScope: () => 'scope',
      onShiftEnded,
    });
    const result = queryClient.getMutationCache().build(queryClient, options).execute(undefined);
    if (status === 200) await expect(result).resolves.toEqual(shift);
    else await expect(result).rejects.toMatchObject({ error: { status } });
    expect(onShiftEnded).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    queryClient.clear();
  },
);
it('late stop response cannot dispose resources of a newly established session', async () => {
  const queryClient = new QueryClient();
  const onShiftEnded = vi.fn();
  let scope = 'old';
  const options = stopWorkShiftMutationOptions({
    client: createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async () => {
        scope = 'new';
        return new Response(JSON.stringify(shift));
      },
    }),
    queryClient,
    sessionScope: 'old',
    accommodationId: 'a',
    getSessionScope: () => scope,
    onShiftEnded,
  });
  await expect(queryClient.getMutationCache().build(queryClient, options).execute(undefined)).rejects.toThrow(
    'Session changed',
  );
  expect(onShiftEnded).not.toHaveBeenCalled();
  queryClient.clear();
});

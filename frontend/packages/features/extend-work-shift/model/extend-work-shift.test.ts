import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { extendWorkShiftMutationOptions, type ExtendWorkShiftInput } from './extend-work-shift';

const shift = {
  id: 'shift',
  staffId: 's',
  accommodationId: 'a',
  startedAt: '2026-10-03T00:00:00Z',
  expectedEndAt: '2026-10-03T09:00:00Z',
  endedAt: null,
};

function setup(status = 200, scope: () => string | null = () => 'scope') {
  const queryClient = new QueryClient();
  const onShiftExtended = vi.fn(async () => undefined);
  const fetcher = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify(status === 200 ? shift : { code: 'STAFF_SHIFT_STALE', message: 'Stale' }), {
        status,
      }),
  );
  const options = extendWorkShiftMutationOptions({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    sessionScope: 'scope',
    accommodationId: 'a',
    getSessionScope: scope,
    onShiftExtended,
  });
  const run = (input: ExtendWorkShiftInput) =>
    queryClient.getMutationCache().build(queryClient, options).execute(input);
  return { queryClient, fetcher, onShiftExtended, run };
}

it('asks for one overtime step against the end the staff member saw, then refreshes the session', async () => {
  const { queryClient, fetcher, onShiftExtended, run } = setup();
  await expect(run({ minutes: 60, expectedEndAt: '2026-10-03T08:00:00.123Z' })).resolves.toEqual(shift);
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect([url, init.method, init.body ?? null]).toEqual([
    'https://api.example/api/staff/accommodations/a/work-shifts/current/extend?minutes=60&expectedEndAt=2026-10-03T08%3A00%3A00.123Z',
    'POST',
    null,
  ]);
  expect(onShiftExtended).toHaveBeenCalledTimes(1);
  await expect(run({ minutes: 45 as 30, expectedEndAt: '2026-10-03T08:00:00Z' })).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
  queryClient.clear();
});

it('leaves the session alone when the end changed or the session did', async () => {
  const stale = setup(409);
  await expect(stale.run({ minutes: 30, expectedEndAt: '2026-10-03T08:00:00Z' })).rejects.toMatchObject({
    error: { status: 409 },
  });
  expect(stale.onShiftExtended).not.toHaveBeenCalled();
  stale.queryClient.clear();
  let scope = 'scope';
  const switched = setup(200, () => scope);
  switched.fetcher.mockImplementation(async () => {
    scope = 'other';
    return Response.json(shift);
  });
  await expect(switched.run({ minutes: 120, expectedEndAt: '2026-10-03T08:00:00Z' })).rejects.toThrow(
    'Session changed',
  );
  expect(switched.onShiftExtended).not.toHaveBeenCalled();
  switched.queryClient.clear();
});

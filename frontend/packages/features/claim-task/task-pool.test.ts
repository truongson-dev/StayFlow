import { expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { taskCollectionQueryOptions, type Task } from '@repo/entities/task';
import { canClaimTask, claimTaskMutationOptions } from './index';

const task: Task = {
  id: 'new',
  canClaim: true,
  accommodationId: 'hotel',
  roomId: null,
  reservationId: null,
  category: 'house-keeping',
  content: 'Clean room',
  status: 'broadcasted',
  createdByStaffId: 'reception',
  origin: 'manual',
  ownerStaffId: null,
  createdAt: '2026-09-12T00:00:00Z',
  updatedAt: '2026-09-12T00:00:00Z',
};

it('counts eligible waiting tasks beyond the first page and reconciles a lost claim', async () => {
  let taken = false;
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (input, init) => {
      if (init?.method === 'POST') {
        taken = true;
        return Response.json({ code: 'CONFLICT', message: 'Already claimed' }, { status: 409 });
      }
      const page = Number(new URL(String(input)).searchParams.get('page'));
      return Response.json({
        items:
          page === 0
            ? [{ ...task, id: 'owned', status: 'claimed', ownerStaffId: 'someone-else', canClaim: false }]
            : [{ ...task, ...(taken ? { status: 'claimed', ownerStaffId: 'someone-else', canClaim: false } : {}) }],
        page,
        size: 100,
        hasNext: page === 0,
      });
    },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const deps = { client, queryClient, sessionScope: 'session', accommodationId: 'hotel' };
  const options = taskCollectionQueryOptions(deps);
  expect(
    (await queryClient.fetchQuery(options)).filter((value) => canClaimTask(value)).map((value) => value.id),
  ).toEqual(['new']);
  const mutation = queryClient.getMutationCache().build(queryClient, claimTaskMutationOptions(deps));
  await expect(mutation.execute('new')).rejects.toThrow();
  expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  expect((await queryClient.fetchQuery(options)).filter((value) => canClaimTask(value))).toEqual([]);
  queryClient.clear();
});

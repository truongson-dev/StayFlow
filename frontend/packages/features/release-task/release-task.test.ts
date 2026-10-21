import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { taskKeys } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';
import { releaseHeldTasksMutationOptions, releaseTaskMutationOptions } from './index';

const task = {
  id: 't1',
  accommodationId: 'h',
  roomId: 'room-1',
  reservationId: 'r1',
  category: 'house-keeping',
  content: 'Thêm khăn',
  status: 'broadcasted',
  createdByStaffId: null,
  origin: 'manual',
  canClaim: false,
  ownerStaffId: null,
  createdAt: '2026-10-03T00:00:00Z',
  updatedAt: '2026-10-03T01:00:00Z',
};

function setup(body: unknown) {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(body));
  const queryClient = new QueryClient();
  const d = {
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'h',
  };
  const calls = () =>
    (fetcher.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [
      url,
      init.method,
      init.body ?? null,
    ]);
  return { d, queryClient, calls };
}

it('releases one task with a trimmed optional reason, without a body, and refreshes the guest chat', async () => {
  const { d, queryClient, calls } = setup(task);
  queryClient.setQueryData(taskKeys.detail('s', 'h', 't1'), task);
  queryClient.setQueryData(conversationKeys.scope('s', 'h'), []);
  const run = (input: { id: string; reason?: string }) =>
    queryClient.getMutationCache().build(queryClient, releaseTaskMutationOptions(d)).execute(input);
  await run({ id: 't1' });
  await run({ id: 't1', reason: '  Khách vắng ' });
  await run({ id: 't1', reason: '   ' });
  await expect(run({ id: 't1', reason: 'x'.repeat(501) })).rejects.toThrow();
  expect(calls()).toEqual([
    ['https://test.invalid/api/task/accommodations/h/tasks/t1/release', 'POST', null],
    ['https://test.invalid/api/task/accommodations/h/tasks/t1/release?reason=Kh%C3%A1ch+v%E1%BA%AFng', 'POST', null],
    ['https://test.invalid/api/task/accommodations/h/tasks/t1/release', 'POST', null],
  ]);
  expect(queryClient.getQueryState(taskKeys.detail('s', 'h', 't1'))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(conversationKeys.scope('s', 'h'))?.isInvalidated).toBe(true);
  queryClient.clear();
});

it('releases every held task at shift end and accepts an empty answer', async () => {
  const { d, queryClient, calls } = setup([task, { ...task, id: 't2', reservationId: null, createdByStaffId: 'r' }]);
  queryClient.setQueryData(taskKeys.detail('s', 'h', 't2'), task);
  const released = await queryClient
    .getMutationCache()
    .build(queryClient, releaseHeldTasksMutationOptions(d))
    .execute({});
  expect(released.map((item) => item.id)).toEqual(['t1', 't2']);
  expect(calls()).toEqual([['https://test.invalid/api/task/accommodations/h/tasks/release-held', 'POST', null]]);
  expect(queryClient.getQueryState(taskKeys.detail('s', 'h', 't2'))?.isInvalidated).toBe(true);
  const none = setup([]);
  await expect(
    none.queryClient.getMutationCache().build(none.queryClient, releaseHeldTasksMutationOptions(none.d)).execute({}),
  ).resolves.toEqual([]);
  queryClient.clear();
  none.queryClient.clear();
});

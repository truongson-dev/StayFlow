import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { completeTaskMutationOptions, type CompleteTaskInput } from './index';

const task = {
  id: 't1',
  accommodationId: 'h',
  roomId: 'room-1',
  reservationId: 'r1',
  category: 'serving',
  content: 'Đơn SO26-0001',
  status: 'completed',
  createdByStaffId: null,
  origin: 'guest',
  canClaim: false,
  ownerStaffId: 'maid',
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T01:00:00Z',
};

it('completes a task, with the answer whether the guest paid the cash and a trimmed note, without a body', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(task));
  const queryClient = new QueryClient();
  const options = completeTaskMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'h',
  });
  const run = (input: CompleteTaskInput) => queryClient.getMutationCache().build(queryClient, options).execute(input);
  await run('t1');
  await run({ id: 't1', cashCollected: false });
  await run({ id: 't1', note: '  Vỡ ly ở minibar ' });
  await run({ id: 't1', note: '   ' });
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(calls.map(([url, init]) => [url, init.method, init.body ?? null])).toEqual([
    ['https://test.invalid/api/task/accommodations/h/tasks/t1/complete', 'POST', null],
    ['https://test.invalid/api/task/accommodations/h/tasks/t1/complete?cashCollected=false', 'POST', null],
    [
      'https://test.invalid/api/task/accommodations/h/tasks/t1/complete?note=V%E1%BB%A1+ly+%E1%BB%9F+minibar',
      'POST',
      null,
    ],
    ['https://test.invalid/api/task/accommodations/h/tasks/t1/complete', 'POST', null],
  ]);
  queryClient.clear();
});

it('preserves both inspection outcomes as query booleans without sending a request body', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(task));
  const queryClient = new QueryClient();
  const options = completeTaskMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'h',
  });
  for (const inspectionPassed of [true, false]) {
    await queryClient
      .getMutationCache()
      .build(queryClient, options)
      .execute({ id: 't1', inspectionPassed, note: 'Check result' });
  }
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('inspectionPassed'))).toEqual([
    'true',
    'false',
  ]);
  expect(fetcher.mock.calls.every(([, init]) => init?.body == null)).toBe(true);
  queryClient.clear();
});

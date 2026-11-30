import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { seeTaskCompletionMutationOptions } from './index';

const task = {
  id: 't1',
  accommodationId: 'h',
  roomId: 'room-1',
  reservationId: 'r1',
  category: 'house-keeping',
  content: 'Khăn',
  status: 'completed',
  createdByStaffId: null,
  origin: 'manual',
  canClaim: false,
  ownerStaffId: null,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T01:00:00Z',
};

it('posts the sight of the completed request without a body and retries a lost one a bounded number of times', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(task));
  const queryClient = new QueryClient();
  const options = seeTaskCompletionMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    accommodationId: 'h',
  });
  expect(options.retry).toBe(2);
  expect(await queryClient.getMutationCache().build(queryClient, options).execute('t1')).toMatchObject({ id: 't1' });
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(calls.map(([url, init]) => [url, init.method, init.body ?? null])).toEqual([
    ['https://test.invalid/api/task/accommodations/h/tasks/t1/completion-seen', 'POST', null],
  ]);
  queryClient.clear();
});

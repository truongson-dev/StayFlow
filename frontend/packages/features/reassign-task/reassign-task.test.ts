import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { reassignTaskMutationOptions, type ReassignTaskInput } from './index';

const task = {
  id: 't1',
  accommodationId: 'h',
  roomId: null,
  reservationId: null,
  category: 'maintenance',
  content: 'Sửa vòi nước',
  status: 'force_assigned',
  createdByStaffId: 'reception',
  origin: 'manual',
  canClaim: false,
  ownerStaffId: 'maid-b',
  createdAt: '2026-10-03T00:00:00Z',
  updatedAt: '2026-10-03T01:00:00Z',
};

it('requires a reason and sends the new holder as query parameters', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(task));
  const queryClient = new QueryClient();
  const options = reassignTaskMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'h',
  });
  const run = (input: ReassignTaskInput & { id: string }) =>
    queryClient.getMutationCache().build(queryClient, options).execute(input);
  await expect(run({ id: 't1', staffId: 'maid-b', reason: '  ' })).rejects.toThrow();
  await expect(run({ id: 't1', staffId: 'maid-b', reason: 'x'.repeat(501) })).rejects.toThrow();
  await expect(run({ id: 't1', staffId: '', reason: 'Hết ca' })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  await expect(run({ id: 't1', staffId: 'maid-b', reason: ' Người cũ hết ca ' })).resolves.toMatchObject({
    ownerStaffId: 'maid-b',
  });
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect([url, init.method, init.body ?? null]).toEqual([
    'https://test.invalid/api/task/accommodations/h/tasks/t1/reassign?staffId=maid-b&reason=Ng%C6%B0%E1%BB%9Di+c%C5%A9+h%E1%BA%BFt+ca',
    'POST',
    null,
  ]);
  queryClient.clear();
});

import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { changeTaskDeferralMutationOptions, changeTaskDeferralSchema } from './index';

const input = {
  id: 'task',
  until: '2026-10-10T10:00:00Z',
  expectedUpdatedAt: '2026-10-10T09:00:00Z',
  reason: 'Guest resting',
};

it('requires an explicit resume value and reason, preserving the stale-write guard', () => {
  expect(changeTaskDeferralSchema.safeParse({ ...input, until: undefined }).success).toBe(false);
  expect(changeTaskDeferralSchema.safeParse({ ...input, reason: ' ' }).success).toBe(false);
  expect(changeTaskDeferralSchema.safeParse({ ...input, expectedUpdatedAt: undefined }).success).toBe(false);
  expect(changeTaskDeferralSchema.parse({ ...input, until: null }).until).toBeNull();
});

it('refreshes stale task state without retrying a rejected deferral', async () => {
  const fetcher = vi.fn(async () => Response.json({ code: 'TASK_STALE_VERSION', message: 'Changed' }, { status: 409 }));
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const mutation = queryClient.getMutationCache().build(
    queryClient,
    changeTaskDeferralMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
      queryClient,
      sessionScope: 'session',
      accommodationId: 'hotel',
    }),
  );
  await expect(mutation.execute(input)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(invalidate).toHaveBeenCalled();
});

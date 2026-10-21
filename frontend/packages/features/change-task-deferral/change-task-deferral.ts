import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { invalidateTaskQueries, MAX_HANDOVER_REASON, taskPath, taskSchema } from '@repo/entities/task';

export const changeTaskDeferralSchema = z.object({
  id: z.string().min(1),
  until: z.iso.datetime({ offset: true }).nullable(),
  expectedUpdatedAt: z.iso.datetime({ offset: true }),
  reason: z.string().trim().min(1).max(MAX_HANDOVER_REASON),
});
export type ChangeTaskDeferralInput = z.infer<typeof changeTaskDeferralSchema>;

export function changeTaskDeferralMutationOptions(d: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: ChangeTaskDeferralInput) => {
      const { id, ...json } = changeTaskDeferralSchema.parse(input);
      return unwrapApiResult(
        await d.client.request(`${taskPath(d.accommodationId, id)}/deferral`, taskSchema, { method: 'PUT', json }),
      );
    },
    onSettled: async (_task, _error, input) => {
      await invalidateTaskQueries(d.queryClient, d.sessionScope, d.accommodationId, input.id);
    },
  });
}

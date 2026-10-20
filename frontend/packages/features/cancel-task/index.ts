import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { taskPath, taskSchema, invalidateTaskQueries } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';

export interface CancelTaskDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Backend owns permissions, lifecycle, SLA and evidence requirements. */
export function cancelTaskMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CancelTaskDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (id: string) =>
      unwrapApiResult(await client.request(`${taskPath(accommodationId, id)}/cancel`, taskSchema, { method: 'POST' })),
    onSuccess: async (task) => {
      await invalidateTaskQueries(queryClient, sessionScope, accommodationId, task.id);
      // Guest create opens chat; assignment changes visibility; cancel/complete archive it.
      // DTO has no channel ID; only this session/accommodation conversation scope is stale.
      if (task.reservationId !== null && task.createdByStaffId === null && task.origin === 'manual') {
        await queryClient.invalidateQueries({ queryKey: conversationKeys.scope(sessionScope, accommodationId) });
      }
    },
  });
}

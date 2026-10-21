import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { MAX_HANDOVER_REASON, taskPath, taskSchema, invalidateTaskQueries } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';

/** Reception names the new holder and must say why (TASK_REASON_REQUIRED). */
export const reassignTaskInputSchema = z.object({
  staffId: z.string().min(1),
  reason: z.string().trim().min(1).max(MAX_HANDOVER_REASON),
});
export type ReassignTaskInput = z.input<typeof reassignTaskInputSchema>;

export interface ReassignTaskDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Hands a held task straight to another eligible on-duty staff member. Backend owns access and eligibility. */
export function reassignTaskMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: ReassignTaskDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: ReassignTaskInput & { id: string }) =>
      unwrapApiResult(
        await client.request(`${taskPath(accommodationId, input.id)}/reassign`, taskSchema, {
          method: 'POST',
          query: reassignTaskInputSchema.parse(input),
        }),
      ),
    onSuccess: async (task) => {
      await invalidateTaskQueries(queryClient, sessionScope, accommodationId, task.id);
      // The guest chat follows the holder; the DTO has no channel ID, so refresh this scope.
      if (task.reservationId !== null && task.createdByStaffId === null && task.origin === 'manual') {
        await queryClient.invalidateQueries({ queryKey: conversationKeys.scope(sessionScope, accommodationId) });
      }
    },
  });
}

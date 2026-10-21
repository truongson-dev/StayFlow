import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { taskPath, taskSchema, invalidateTaskQueries } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';
import { z } from 'zod';
export const assignTaskInputSchema = z.object({ staffId: z.string().min(1) });
export type AssignTaskInput = z.infer<typeof assignTaskInputSchema>;

export interface AssignTaskDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Backend owns permissions, lifecycle, SLA and evidence requirements. */
export function assignTaskMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: AssignTaskDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: AssignTaskInput & { id: string }) =>
      unwrapApiResult(
        await client.request(`${taskPath(accommodationId, input.id)}/assign`, taskSchema, {
          method: 'POST',
          json: assignTaskInputSchema.parse(input),
        }),
      ),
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

export { canAssignTask, canReassignTask, canReleaseTask } from './model/eligibility';
export { taskAssignmentFieldErrors, taskAssignmentFieldOrder, type TaskAssignmentField } from './model/field-errors';

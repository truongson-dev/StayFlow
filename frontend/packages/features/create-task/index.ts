import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { taskCollectionPath, taskSchema, invalidateTaskQueries } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';
import { createTaskInputSchema, type CreateTaskInput } from './model/create-task-input';

export { createTaskInputSchema, type CreateTaskInput } from './model/create-task-input';
export {
  createTaskFieldErrors,
  createTaskFieldOrder,
  type CreateTaskDraft,
  type CreateTaskField,
} from './model/field-errors';

export interface CreateTaskDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Backend owns permissions, lifecycle, SLA and evidence requirements. */
export function createTaskMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CreateTaskDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CreateTaskInput) =>
      unwrapApiResult(
        await client.request(taskCollectionPath(accommodationId), taskSchema, {
          method: 'POST',
          json: createTaskInputSchema.parse(input),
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

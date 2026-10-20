import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  MAX_HANDOVER_REASON,
  taskCollectionPath,
  taskKeys,
  taskPath,
  taskSchema,
  type Task,
} from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';

export interface ReleaseTaskDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** The holder's reason is optional; reception must give one (TASK_REASON_REQUIRED). */
export type ReleaseTaskInput = { id: string; reason?: string };

const releaseReasonSchema = z.string().trim().max(MAX_HANDOVER_REASON).optional();
const reason = (value: string | undefined) => releaseReasonSchema.parse(value) || undefined;

/** Lists always change; so does each released task's detail. */
async function refresh(d: ReleaseTaskDependencies, tasks: Task[]) {
  await Promise.all([
    d.queryClient.invalidateQueries({ queryKey: taskKeys.lists(d.sessionScope, d.accommodationId) }),
    ...tasks.map((task) =>
      d.queryClient.invalidateQueries({ queryKey: taskKeys.detail(d.sessionScope, d.accommodationId, task.id) }),
    ),
  ]);
  // A released guest request leaves its holder's chat; the DTO has no channel ID, so refresh this scope.
  if (tasks.some((task) => task.reservationId !== null && task.createdByStaffId === null && task.origin === 'manual'))
    await d.queryClient.invalidateQueries({ queryKey: conversationKeys.scope(d.sessionScope, d.accommodationId) });
}

/** Gives one held task back to the pool (or to reception once it is late). Backend owns access and SLA. */
export function releaseTaskMutationOptions(d: ReleaseTaskDependencies) {
  return mutationOptions({
    retry: false,
    // Query, never a body: Android's expo/fetch sends a body-less POST as one byte the backend does not read.
    mutationFn: async (input: ReleaseTaskInput) =>
      unwrapApiResult(
        await d.client.request(`${taskPath(d.accommodationId, input.id)}/release`, taskSchema, {
          method: 'POST',
          query: { reason: reason(input.reason) },
        }),
      ),
    onSuccess: (task) => refresh(d, [task]),
  });
}

/** Shift end: gives back every task the caller still holds; resolves to the released tasks (possibly none). */
export function releaseHeldTasksMutationOptions(d: ReleaseTaskDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: { reason?: string } = {}) =>
      unwrapApiResult(
        await d.client.request(`${taskCollectionPath(d.accommodationId)}/release-held`, z.array(taskSchema), {
          method: 'POST',
          query: { reason: reason(input.reason) },
        }),
      ),
    onSuccess: (tasks) => refresh(d, tasks),
  });
}

import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { taskPath, taskSchema, invalidateTaskQueries } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';

export interface CompleteTaskDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** The backend keeps at most this many characters of a completion note. */
export const MAX_COMPLETION_NOTE = 500;

/**
 * A task id, or with the housekeeper's optional `note` (e.g. damage an inspection found) and, for the delivery of a
 * guest's cash order, their answer whether the guest paid them (the backend asks with
 * INVENTORY_ORDER_CASH_ANSWER_REQUIRED and `params.total` when it is missing).
 */
export type CompleteTaskInput =
  string | { id: string; cashCollected?: boolean; note?: string; inspectionPassed?: boolean };

/** Backend owns permissions, lifecycle and SLA; photos, videos and the note of a completion are optional. */
export function completeTaskMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CompleteTaskDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CompleteTaskInput) => {
      const { id, cashCollected, note, inspectionPassed } = typeof input === 'string' ? { id: input } : input;
      // Query, never a body: Android's expo/fetch sends a body-less POST as one byte the backend does not read.
      return unwrapApiResult(
        await client.request(`${taskPath(accommodationId, id)}/complete`, taskSchema, {
          method: 'POST',
          query: { cashCollected, inspectionPassed, note: note?.trim() || undefined },
        }),
      );
    },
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

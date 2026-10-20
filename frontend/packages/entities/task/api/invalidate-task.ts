import type { QueryClient } from '@tanstack/react-query';
import { taskKeys } from './task-query';

/** Refresh only this task's nested reads and the accommodation task lists. */
export async function invalidateTaskQueries(
  queryClient: QueryClient,
  sessionScope: string,
  accommodationId: string,
  taskId: string,
) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: taskKeys.lists(sessionScope, accommodationId) }),
    queryClient.invalidateQueries({ queryKey: taskKeys.detail(sessionScope, accommodationId, taskId) }),
  ]);
}

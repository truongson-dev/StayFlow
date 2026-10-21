import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { taskPath, taskKeys, type Task } from '@repo/entities/task';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { notificationKeys } from '@repo/entities/notification';

export function canDeleteInternalTask(task: Task, access: MyAccess): boolean {
  return Boolean(
    access.type === 'STAFF' &&
    task.createdByStaffId &&
    task.reservationId === null &&
    task.origin === 'manual' &&
    !task.ownerStaffId &&
    !['completed', 'cancelled_by_guest'].includes(task.status) &&
    access.roleCodes.includes('receptionist') &&
    hasPermission(access, 'task.task.create'),
  );
}
export function deleteInternalTaskMutationOptions(d: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async (id: string) => {
      unwrapApiResult(await d.client.request(taskPath(d.accommodationId, id), z.unknown(), { method: 'DELETE' }));
      return id;
    },
    onSuccess: async (id) => {
      d.queryClient.removeQueries({ queryKey: taskKeys.detail(d.sessionScope, d.accommodationId, id) });
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: taskKeys.lists(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: notificationKeys.scope(d.sessionScope, d.accommodationId) }),
      ]);
    },
  });
}

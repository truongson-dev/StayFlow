import { canAssignTask } from '@repo/features/assign-task';
import type { TaskDispatcherAccess } from '@repo/entities/access';
import type { Task } from '@repo/entities/task';

/** The desk intervenes only after the server escalates the task to reception. */
export function canDispatchReceptionTask(
  access: TaskDispatcherAccess,
  task: Pick<Task, 'status' | 'ownerStaffId' | 'deferredUntil'> | undefined,
) {
  return task?.status === 'escalated_to_reception' && canAssignTask(access, task);
}

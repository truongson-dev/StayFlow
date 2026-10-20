import { isTaskDispatcher as isDispatcher, type TaskDispatcherAccess as Dispatcher } from '@repo/entities/access';
import type { Task } from '@repo/entities/task';

const isHeld = (task: Pick<Task, 'status' | 'ownerStaffId'> | null | undefined) =>
  Boolean(task && task.ownerStaffId !== null && (task.status === 'claimed' || task.status === 'force_assigned'));

/**
 * A dispatcher sends any open task nobody holds, before or after its escalation, as a HotSOS dispatcher does (REQ-03).
 * Presentation eligibility; backend rechecks actor access and task state atomically.
 */
export function canAssignTask(
  actor: Dispatcher,
  task: Pick<Task, 'status' | 'ownerStaffId' | 'deferredUntil'> | null | undefined,
) {
  return (
    isDispatcher(actor) &&
    Boolean(
      task &&
      !task.deferredUntil &&
      (task.status === 'broadcasted' || task.status === 'escalated_to_reception') &&
      task.ownerStaffId === null,
    )
  );
}

/** Reception or a manager may hand a held task to someone else; backend rechecks access and the new holder. */
export function canReassignTask(
  actor: Dispatcher,
  task: Pick<Task, 'status' | 'ownerStaffId' | 'deferredUntil'> | null | undefined,
) {
  return isDispatcher(actor) && !task?.deferredUntil && isHeld(task);
}

/** Reception or a manager may take a held task back into the pool; the holder releases from their own app. */
export function canReleaseTask(actor: Dispatcher, task: Pick<Task, 'status' | 'ownerStaffId'> | null | undefined) {
  return isDispatcher(actor) && isHeld(task);
}

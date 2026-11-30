import { isTaskDispatcher, type TaskDispatcherAccess } from '@repo/entities/access';
import { isGuestRequest, isTaskTerminal, type Task } from '@repo/entities/task';

/**
 * A dispatcher may close an open guest request, held or not (REQ-02). Presentation eligibility; the backend rechecks
 * access and the task state.
 */
export function canCloseGuestRequest(
  actor: TaskDispatcherAccess,
  task: Pick<Task, 'status' | 'reservationId' | 'createdByStaffId' | 'origin'> | null | undefined,
) {
  return isTaskDispatcher(actor) && Boolean(task && isGuestRequest(task) && !isTaskTerminal(task));
}

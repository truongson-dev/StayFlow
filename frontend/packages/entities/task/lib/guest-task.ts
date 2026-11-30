import type { Task } from '../model/task.schema';
/** The guest cancelled the request, or reception withdrew it when cancelling the guest's order. */
export function isTaskCancelled(task: Pick<Task, 'status'>): boolean {
  return task.status === 'cancelled_by_guest' || task.status === 'cancelled_by_reception';
}
export function isTaskTerminal(task: Pick<Task, 'status'>): boolean {
  return task.status === 'completed' || isTaskCancelled(task);
}
/**
 * A request the guest raised from the stay. Only these tasks have a conversation: the backend opens the task channel
 * when a guest creates the task, never for internal work or the inspection Booking raises before checkout.
 */
export function isGuestRequest(task: Pick<Task, 'reservationId' | 'createdByStaffId' | 'origin'>): boolean {
  return task.reservationId !== null && task.createdByStaffId === null && task.origin === 'manual';
}
/**
 * Display eligibility; server rechecks ownership and concurrent assignment on cancel. Read from the status alone: a
 * guest never sees who holds the request (REQ-01), and only a request waiting for staff has no holder.
 */
export function isGuestTaskCancellable(
  task: Pick<Task, 'status' | 'reservationId' | 'createdByStaffId' | 'origin'>,
  reservationId: string,
): boolean {
  return (
    task.reservationId === reservationId &&
    isGuestRequest(task) &&
    (task.status === 'broadcasted' || task.status === 'escalated_to_reception')
  );
}

/**
 * Public lifecycle phase: guest responses deliberately hide the holder ID (REQ-01).
 * Task invariants guarantee a holder while claimed/force-assigned; release returns to a waiting status.
 * This is presentation eligibility, not channel authorization or proof of a staff member's identity.
 */
export function guestRequestPhase(task: Pick<Task, 'status'>): 'waiting' | 'assigned' | 'completed' | 'cancelled' {
  if (isTaskCancelled(task)) return 'cancelled';
  if (task.status === 'completed') return 'completed';
  if (task.status === 'claimed' || task.status === 'force_assigned') return 'assigned';
  return 'waiting';
}

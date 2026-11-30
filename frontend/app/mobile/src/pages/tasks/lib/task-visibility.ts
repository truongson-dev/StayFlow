import type { Task } from '@repo/entities/task';

/** The API scopes this collection to the viewer. Escalation closes self-claim, not visibility. */
export function isWaitingTask(task: Task, canClaim: (task: Task) => boolean): boolean {
  return canClaim(task) || (task.ownerStaffId === null && task.status === 'escalated_to_reception');
}

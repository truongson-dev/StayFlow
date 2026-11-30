import type { Task } from '@repo/entities/task';

/** The server evaluates permissions, duty, task state and SLA for the current viewer. */
export function canClaimTask(task: Pick<Task, 'canClaim'> | null | undefined): boolean {
  return task?.canClaim === true;
}

import type { Task, TaskActivity } from '../model/task.schema';

/** The housekeeper's optional remark on finishing (e.g. damage an inspection found), kept on the `complete` step. */
export const taskCompletionNote = (activities: readonly Pick<TaskActivity, 'action' | 'details'>[]): string | null =>
  activities.find((item) => item.action === 'complete')?.details.note ?? null;

/**
 * When a completed task was finished: its `complete` step, or, before the timeline loads, the task's last change, which
 * for a completed task is that step too (the history card reads the same). Null while the task is not completed.
 */
export const taskCompletedAt = (
  task: Pick<Task, 'status' | 'updatedAt'>,
  activities: readonly Pick<TaskActivity, 'action' | 'occurredAt'>[] | undefined,
): string | null =>
  task.status !== 'completed'
    ? null
    : (activities?.find((item) => item.action === 'complete')?.occurredAt ?? task.updatedAt);

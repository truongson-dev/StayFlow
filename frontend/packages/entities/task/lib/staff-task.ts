import type { Task } from '../model/task.schema';

export function isStaffTaskInProgress(task: Pick<Task, 'status' | 'ownerStaffId'>, staffId: string): boolean {
  return task.ownerStaffId === staffId && (task.status === 'claimed' || task.status === 'force_assigned');
}

/** Mirrors backend TaskCategory.requiredRole: every category is done by housekeeping, so only that role takes tasks. */
export const TASK_STAFF_ROLE = 'housekeeper';

/** Whether a staff member with these roles is ever offered or assigned a task; backend remains authoritative. */
export function takesTasks(roleCodes: readonly string[]): boolean {
  return roleCodes.includes(TASK_STAFF_ROLE);
}

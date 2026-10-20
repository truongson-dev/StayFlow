import type { MyAccess } from './access.schema';

export type TaskDispatcherAccess = Pick<MyAccess, 'type' | 'roleCodes' | 'permissionCodes'> | null | undefined;

/**
 * Receptionists and managers holding `task.task.assign` send, hand over and close tasks, as the backend's
 * `TaskAccessPolicy.dispatches` (REQ-06). UI affordance only; the backend authorizes every operation.
 */
export function isTaskDispatcher(access: TaskDispatcherAccess): boolean {
  return Boolean(
    access &&
    access.type === 'STAFF' &&
    access.roleCodes.some((role) => role === 'receptionist' || role === 'manager') &&
    access.permissionCodes.includes('task.task.assign'),
  );
}

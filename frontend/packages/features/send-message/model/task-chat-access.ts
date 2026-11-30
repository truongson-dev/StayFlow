import { hasPermission, isTenantAdministrator, type MyAccess } from '@repo/entities/access';
import { isGuestRequest, isTaskTerminal, type Task } from '@repo/entities/task';

export type TaskChatActor = Pick<MyAccess, 'type' | 'id' | 'roleCodes' | 'permissionCodes'> | null | undefined;
export type TaskChatTask = Pick<Task, 'status' | 'reservationId' | 'createdByStaffId' | 'origin' | 'ownerStaffId'>;

/**
 * A guest request's chat belongs to the guest, the staff member holding the request, and the hotel's tenant
 * administrators (its Owner and managers), as the backend's `ChannelAccessPolicy`. Other staff, the request pool
 * included, never open it. UI affordance only; the backend authorizes every read and write.
 */
export function canOpenTaskChat(actor: TaskChatActor, task: TaskChatTask | null | undefined): boolean {
  if (!actor || !task || !isGuestRequest(task)) return false;
  return isTenantAdministrator(actor) || (actor.type === 'STAFF' && task.ownerStaffId === actor.id);
}

/** Whoever may open the chat answers in it while the request is open; a finished request keeps its history read only. */
export function canWriteTaskChat(actor: TaskChatActor, task: TaskChatTask | null | undefined): boolean {
  return (
    !!task &&
    canOpenTaskChat(actor, task) &&
    !isTaskTerminal(task) &&
    hasPermission(actor, 'communication.message.send')
  );
}

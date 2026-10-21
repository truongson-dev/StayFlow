import type { TaskActivity } from '../model/task.schema';

type HolderStep = Pick<TaskActivity, 'action' | 'actorStaffId' | 'details'>;

/** A step that gives the task a holder: a claim, an assignment, or reception handing it to someone else. */
export const isTaskReceipt = (item: Pick<TaskActivity, 'action'>) =>
  item.action === 'claim' || item.action === 'assign' || item.action === 'reassign';

/**
 * The step that gave the task its current holder, from activities in chronological order, or null when the task
 * was never received or was released afterwards.
 */
export function currentTaskReceipt<T extends Pick<TaskActivity, 'action'>>(activities: readonly T[]): T | null {
  for (let index = activities.length - 1; index >= 0; index -= 1) {
    const item = activities[index]!;
    if (item.action === 'release') return null;
    if (isTaskReceipt(item)) return item;
  }
  return null;
}

/**
 * Names who received the task at each step, fed activities newest first (the API order) starting from the
 * current holder. An `assign` step does not record its assignee; it is whoever held the task until the next
 * release or reassignment, whose `fromStaffId` names them, or the current holder when none followed.
 */
export function createTaskRecipientTracker(ownerStaffId: string | null) {
  let holder = ownerStaffId;
  return (item: HolderStep): string | null => {
    const after = holder;
    if (item.action === 'claim' || item.action === 'assign') holder = null;
    else if (item.action === 'release' || item.action === 'reassign') holder = item.details.fromStaffId ?? null;
    if (item.action === 'claim') return item.actorStaffId;
    if (item.action === 'assign') return after;
    if (item.action === 'reassign') return item.details.toStaffId ?? after;
    return null;
  };
}

/**
 * The reason reception or the holder gave when the task changed hands, or reception's reason for closing a guest
 * request (REQ-02). Other withdrawals record a system code, never shown as a reason.
 */
export const taskHandoverReason = (item: Pick<TaskActivity, 'action' | 'details'>): string | null =>
  item.action === 'release' ||
  item.action === 'reassign' ||
  (item.action === 'withdraw' && item.details.trigger === 'dispatcher')
    ? (item.details.reason ?? null)
    : null;

const releaseTriggers = ['self', 'dispatcher', 'shift_ending', 'shift_ended', 'access_revoked'] as const;
/** TaskReleaseTrigger: the holder, reception, the holder's shift-end answer, or the shift ending unanswered. */
export type TaskReleaseTrigger = (typeof releaseTriggers)[number];
export const taskReleaseTrigger = (item: Pick<TaskActivity, 'action' | 'details'>): TaskReleaseTrigger | null =>
  item.action === 'release' ? (releaseTriggers.find((trigger) => trigger === item.details.trigger) ?? null) : null;

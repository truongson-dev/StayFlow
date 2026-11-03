import { isTaskTerminal, type Task } from '@repo/entities/task';

export type TaskListStatus = Task['status'] | 'open' | 'history' | 'all';

export const terminalTaskStatuses: Task['status'][] = ['completed', 'cancelled_by_guest', 'cancelled_by_reception'];

const openTaskStatuses: Task['status'][] = ['broadcasted', 'escalated_to_reception', 'claimed', 'force_assigned'];

export const concreteTaskStatuses: Task['status'][] = [...openTaskStatuses, ...terminalTaskStatuses];

export function taskStatusFilters(status: TaskListStatus) {
  if (status === 'all') return {};
  if (status === 'history') return { statuses: terminalTaskStatuses };
  return { status };
}

/** Closed work is ordered by its terminal change; other tabs retain the API's established creation order. */
export function taskListSort(status: TaskListStatus): 'created_desc' | 'updated_desc' {
  return taskStatusTab(status) === 'history' ? 'updated_desc' : 'created_desc';
}

export function taskStatusTab(status: TaskListStatus): 'open' | 'history' | 'all' {
  if (status === 'all') return 'all';
  if (status === 'history' || terminalTaskStatuses.includes(status as Task['status'])) return 'history';
  return 'open';
}

export function taskStatusOptions(status: TaskListStatus): Task['status'][] {
  const tab = taskStatusTab(status);
  if (tab === 'open') return openTaskStatuses;
  if (tab === 'history') return terminalTaskStatuses;
  return concreteTaskStatuses;
}

/** Overdue is a processing-deadline state of open work, so a closed-only status can never match it. */
export function taskOverdueApplies(status: TaskListStatus): boolean {
  return taskStatusTab(status) !== 'history';
}

/** A recorded deferral pauses the processing clock; resuming moves the deadline, so deferred work is never overdue. */
export function taskIsOverdue(
  task: Pick<Task, 'status' | 'processingDeadlineAt' | 'deferredUntil'>,
  now = Date.now(),
): boolean {
  return (
    !isTaskTerminal(task) &&
    !task.deferredUntil &&
    Boolean(task.processingDeadlineAt && Date.parse(task.processingDeadlineAt) < now)
  );
}

/** The same attribution as the reception extension: guest requests, work a staff member is named on, then system work. */
export function taskSource(
  task: Pick<Task, 'reservationId' | 'createdByStaffId' | 'origin'>,
): 'guest' | 'internal' | 'system' {
  if (task.reservationId && !task.createdByStaffId && task.origin === 'manual') return 'guest';
  return task.createdByStaffId ? 'internal' : 'system';
}

/**
 * The URL echoes every search the page commits. Only a change made elsewhere (history, a link, a reset) replaces
 * what is being typed; the echo of the page's own last commit keeps the newer draft.
 */
export function searchDraftAfterUrlChange(draft: string, search: string, committed: string | undefined): string {
  return search === committed ? draft : search;
}

export function taskEmptyStateKey(
  status: TaskListStatus,
  hasActiveFilters: boolean,
  page = 0,
):
  | 'Không có công việc đang mở.'
  | 'Chưa có công việc đã hoàn thành hoặc bị hủy.'
  | 'Chưa có công việc nào.'
  | 'Không tìm thấy công việc phù hợp với bộ lọc.'
  | 'Trang này không còn công việc.' {
  if (page > 0) return 'Trang này không còn công việc.';
  if (hasActiveFilters) return 'Không tìm thấy công việc phù hợp với bộ lọc.';
  const tab = taskStatusTab(status);
  if (tab === 'open') return 'Không có công việc đang mở.';
  if (tab === 'history') return 'Chưa có công việc đã hoàn thành hoặc bị hủy.';
  return 'Chưa có công việc nào.';
}

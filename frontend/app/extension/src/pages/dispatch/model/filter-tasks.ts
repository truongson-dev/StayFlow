import type { Task, TaskListFilters } from '@repo/entities/task';

export type TaskSourceFilter = 'all' | 'guest' | 'internal';
/** R5-26: the desk works the open list by default; finished tasks are one filter away. */
export type TaskStatusFilter = 'all' | 'open' | Task['status'] | readonly Task['status'][];
export interface TaskFilters {
  filter: TaskSourceFilter;
  status: TaskStatusFilter;
  taskFrom: string;
  taskUntil: string;
}
export const defaultTaskFilters: TaskFilters = { filter: 'all', status: 'open', taskFrom: '', taskUntil: '' };

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const date = new Date(`${value}T00:00:00`);
  const [year, month, day] = value.split('-').map(Number);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== day
  )
    return;
  return date;
}
/** Calendar days use the same local timezone as the picker; end day is inclusive. */
export function taskCreationRange(
  from: string,
  until: string,
): Pick<TaskListFilters, 'createdFrom' | 'createdUntil'> | undefined {
  const start = from ? calendarDate(from) : undefined;
  const end = until ? calendarDate(until) : undefined;
  if ((from && !start) || (until && !end) || (start && end && start > end)) return;
  if (end) end.setDate(end.getDate() + 1);
  return {
    ...(start ? { createdFrom: start.toISOString() } : {}),
    ...(end ? { createdUntil: end.toISOString() } : {}),
  };
}
export function dispatchTaskFilters(value: TaskFilters, search: string): TaskListFilters {
  return {
    ...taskCreationRange(value.taskFrom, value.taskUntil),
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(value.filter !== 'all' ? { source: value.filter } : {}),
    ...(Array.isArray(value.status)
      ? value.status.length
        ? { statuses: [...value.status].sort() }
        : {}
      : value.status !== 'all'
        ? { status: value.status as Exclude<TaskStatusFilter, readonly Task['status'][] | 'all'> }
        : {}),
  };
}

/** R6-web-19: the list is on its opening view (open tasks, no search), where an empty answer means a quiet desk. */
export function isDefaultTaskView(value: TaskFilters, search: string) {
  return (
    !search.trim() &&
    value.filter === defaultTaskFilters.filter &&
    value.status === defaultTaskFilters.status &&
    !value.taskFrom &&
    !value.taskUntil
  );
}

/** Every task created on the hotel day [today], whatever its state: the view the quiet-desk summary links to. */
export function todayTaskFilters(today: string): TaskFilters {
  return { ...defaultTaskFilters, status: 'all', taskFrom: today, taskUntil: today };
}

/** What the desk did today in numbers: tasks created, finished, cancelled. Open ones are on the list itself. */
export function todayTaskSummary(tasks: readonly Pick<Task, 'status'>[]) {
  return {
    created: tasks.length,
    completed: tasks.filter((task) => task.status === 'completed').length,
    cancelled: tasks.filter((task) => task.status === 'cancelled_by_guest' || task.status === 'cancelled_by_reception')
      .length,
  };
}

const openStatuses: readonly Task['status'][] = ['broadcasted', 'claimed', 'escalated_to_reception', 'force_assigned'];
export function selectedTaskStatuses(status: TaskStatusFilter): readonly Task['status'][] {
  if (status === 'open') return openStatuses;
  if (status === 'all') return [];
  return typeof status === 'string' ? [status] : status;
}
export function toggleTaskStatus(current: TaskStatusFilter, value: Task['status']): TaskStatusFilter {
  const selected = selectedTaskStatuses(current);
  const next = selected.includes(value) ? selected.filter((status) => status !== value) : [...selected, value];
  return next.length ? [...next].sort() : 'all';
}

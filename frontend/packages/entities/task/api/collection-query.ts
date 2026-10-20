import { throwIfAborted } from '@repo/shared/lib';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createTaskApi } from './task-api';
import { taskKeys, taskActivitiesQueryOptions } from './task-query';
import { createTaskRecipientTracker, isTaskReceipt } from '../lib/task-handover';
import {
  taskListInputSchema,
  taskListFiltersSchema,
  type TaskListFilters,
  type Task,
  type TaskActivity,
} from '../model/task.schema';
export interface TaskCollectionDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}

export function taskReceivedQueryOptions(d: TaskCollectionDependencies, id: string) {
  return queryOptions({
    // Keep this under the package's activity key so task mutations invalidate it.
    queryKey: [...taskKeys.activities(d.sessionScope, d.accommodationId, id), 'received'],
    queryFn: async ({ signal }) => {
      const api = createTaskApi(d.client);
      // The API orders newest first. Summary data must not depend on which
      // timeline page the user happens to be reading.
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(await api.activities(d.accommodationId, id, { page, size: 100 }, signal));
        // A release after the last receipt leaves the task without a holder.
        const latest = result.items.find((item) => isTaskReceipt(item) || item.action === 'release');
        if (latest) return latest.action === 'release' ? null : latest;
        if (!result.hasNext) return null;
      }
    },
  });
}

/** History follows the server task revision, including routing changes that do not edit its content. */
export function taskTimelineQueryOptions(d: TaskCollectionDependencies, id: string, updatedAt?: Task['updatedAt']) {
  return queryOptions({
    queryKey: [...taskKeys.activities(d.sessionScope, d.accommodationId, id), 'chronological', updatedAt],
    queryFn: async ({ signal }) => {
      const items: TaskActivity[] = [];
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createTaskApi(d.client).activities(d.accommodationId, id, { page, size: 100 }, signal),
        );
        items.push(...result.items);
        if (!result.hasNext) break;
      }
      return {
        items: items.sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt) || a.id.localeCompare(b.id)),
      };
    },
  });
}

export function taskCollectionQueryOptions(d: TaskCollectionDependencies, filters: TaskListFilters = {}) {
  const input = taskListInputSchema.parse({ ...filters, page: 0, size: 100 });
  const normalized = taskListFiltersSchema.parse(input);
  const filtered = Object.values(normalized).some((value) => value !== undefined);
  return queryOptions({
    queryKey: [...taskKeys.lists(d.sessionScope, d.accommodationId), 'collection', ...(filtered ? [normalized] : [])],
    queryFn: async ({ signal }) => {
      const tasks = new Map<string, Task>();
      const api = createTaskApi(d.client);
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(await api.list(d.accommodationId, { ...input, page }, signal));
        for (const task of result.items) tasks.set(task.id, task);
        if (!result.hasNext) return [...tasks.values()];
      }
    },
  });
}

export function shiftTaskProgressQueryOptions(
  d: TaskCollectionDependencies & { queryClient: QueryClient },
  staffId: string | undefined,
  shift: { startedAt: string; expectedEndAt: string } | null,
  tasks: Task[] | undefined,
) {
  return queryOptions({
    queryKey: [
      ...taskKeys.lists(d.sessionScope, d.accommodationId),
      'shift-progress',
      staffId,
      shift,
      tasks?.map((task) => [task.id, task.updatedAt]),
    ],
    queryFn: async ({ signal }) => {
      if (!shift) return { completed: 0, total: 0 };
      const start = Date.parse(shift.startedAt);
      const end = Date.parse(shift.expectedEndAt);
      let total = 0;
      let completed = 0;
      for (const task of tasks ?? []) {
        if (task.ownerStaffId !== staffId || Date.parse(task.createdAt) >= end || Date.parse(task.updatedAt) < start)
          continue;
        let receivedInShift = false;
        // A reassignment hands the task over too; count only steps that gave it to this staff member.
        const recipient = createTaskRecipientTracker(task.ownerStaffId);
        for (let page = 0; ; page += 1) {
          throwIfAborted(signal);
          const result = await d.queryClient.fetchQuery(versionedTaskActivitiesQueryOptions(d, task, page));
          throwIfAborted(signal);
          receivedInShift ||= result.items.some(
            (event) =>
              recipient(event) === staffId &&
              Date.parse(event.occurredAt) >= start &&
              Date.parse(event.occurredAt) < end,
          );
          if (receivedInShift || !result.hasNext) break;
        }
        if (receivedInShift) {
          total += 1;
          if (task.status === 'completed' && Date.parse(task.updatedAt) < end) completed += 1;
        }
      }
      return { completed, total };
    },
  });
}

/** Reuse task activity pages only for the same server task revision. */
export function versionedTaskActivitiesQueryOptions(
  d: TaskCollectionDependencies,
  task: Pick<Task, 'id' | 'updatedAt'>,
  page: number,
) {
  const options = taskActivitiesQueryOptions(d.client, d.sessionScope, d.accommodationId, task.id, { page, size: 100 });
  return queryOptions({
    queryKey: [...options.queryKey, task.updatedAt],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await createTaskApi(d.client).activities(d.accommodationId, task.id, { page, size: 100 }, signal),
      ),
    staleTime: 30_000,
    gcTime: 60_000,
  });
}

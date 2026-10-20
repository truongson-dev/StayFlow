import { throwIfAborted } from '@repo/shared/lib';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { createStaffApi, staffKeys, type StaffActivity } from '@repo/entities/staff';
import { createTaskRecipientTracker, versionedTaskActivitiesQueryOptions, type Task } from '@repo/entities/task';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export type ActivityHistoryItem = StaffActivity & { task?: Task };
export interface ActivityHistoryDependencies {
  queryClient: QueryClient;
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
export interface ActivityHistoryInput {
  ids: string[];
  range: { from?: string; until?: string };
  snapshotUntil: string;
  cursor?: string;
  pageSize?: number;
  tasks?: Task[];
}
export function activityHistorySnapshot(until?: string, now = Date.now()) {
  return new Date(Math.min(now, until ? Date.parse(until) : Infinity)).toISOString();
}

/** Compose staff and task histories above both entity slices. */
export function staffActivityHistoryQueryOptions(
  d: ActivityHistoryDependencies,
  { ids, range, snapshotUntil, cursor, pageSize = 20, tasks }: ActivityHistoryInput,
) {
  const canReadTasks = tasks !== undefined;
  return queryOptions({
    queryKey: [
      ...staffKeys.activities(d.sessionScope, d.accommodationId),
      'combined-history',
      pageSize,
      ids,
      range,
      snapshotUntil,
      cursor,
      canReadTasks ? tasks?.map((task) => [task.id, task.updatedAt]) : null,
    ],
    queryFn: async ({ signal }) => {
      if (range.from && Date.parse(range.from) >= Date.parse(snapshotUntil)) return { items: [], nextCursor: null };
      const page = cursor ? Number(cursor) : 0;
      const required = (page + 1) * pageSize + 1;
      const api = createStaffApi(d.client);
      const collected: ActivityHistoryItem[] = [];
      // Public API cursors remain opaque. Read only the prefix needed for this
      // merged page from each staff stream, sequentially to limit server load.
      for (const staffId of ids) {
        let next: string | undefined;
        let count = 0;
        do {
          throwIfAborted(signal);
          const result = unwrapApiResult(
            await api.listActivities(
              d.accommodationId,
              { ...range, until: snapshotUntil, staffId, cursor: next, size: Math.min(100, required - count) },
              signal,
            ),
          );
          collected.push(...result.items);
          count += result.items.length;
          next = result.nextCursor ?? undefined;
        } while (next && count < required);
      }
      if (canReadTasks) {
        for (const task of tasks ?? []) {
          if (
            (range.from && Date.parse(task.updatedAt) < Date.parse(range.from)) ||
            Date.parse(task.createdAt) >= Date.parse(snapshotUntil)
          )
            continue;
          // Pages run newest first, so the tracker knows who held the task after each step.
          const recipientOf = createTaskRecipientTracker(task.ownerStaffId);
          for (let page = 0; ; page += 1) {
            throwIfAborted(signal);
            const result = await d.queryClient.fetchQuery(versionedTaskActivitiesQueryOptions(d, task, page));
            throwIfAborted(signal);
            for (const event of result.items) {
              const recipient = recipientOf(event);
              if (
                Date.parse(event.occurredAt) >= Date.parse(snapshotUntil) ||
                (range.from && Date.parse(event.occurredAt) < Date.parse(range.from))
              )
                continue;
              if (event.actorStaffId && ids.includes(event.actorStaffId))
                collected.push({
                  id: event.id,
                  accommodationId: d.accommodationId,
                  staffId: event.actorStaffId,
                  workShiftId: null,
                  action: `task.task.${event.action}`,
                  targetType: 'TASK',
                  targetId: task.id,
                  details: event.details,
                  occurredAt: event.occurredAt,
                  task,
                });
              // An assignment or reassignment also belongs to the staff member who received the task.
              if (
                (event.action === 'assign' || event.action === 'reassign') &&
                recipient &&
                recipient !== event.actorStaffId &&
                ids.includes(recipient)
              ) {
                collected.push({
                  id: `${event.id}:recipient`,
                  accommodationId: d.accommodationId,
                  staffId: recipient,
                  workShiftId: null,
                  action: 'task.task.assigned',
                  targetType: 'TASK',
                  targetId: task.id,
                  details: event.details,
                  occurredAt: event.occurredAt,
                  task,
                });
              }
            }
            if (!result.hasNext) break;
          }
        }
      }
      collected.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || b.id.localeCompare(a.id));
      return {
        items: collected.slice(page * pageSize, (page + 1) * pageSize),
        nextCursor: collected.length > (page + 1) * pageSize ? String(page + 1) : null,
      };
    },
  });
}

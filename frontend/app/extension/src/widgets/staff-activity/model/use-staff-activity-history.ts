import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  staffActivityHistoryQueryOptions,
  activityHistorySnapshot,
  type ActivityHistoryItem,
} from '@repo/features/view-staff-activity';
export type { ActivityHistoryItem };
import { useActivityTasks } from './use-activity-tasks';
import type { CreateTaskDependencies } from '@repo/features/create-task';

export function useStaffActivityHistory(
  d: CreateTaskDependencies,
  selectedId: string | undefined,
  staffIds: string[],
  range: { from?: string; until?: string },
  cursor: string | undefined,
  canReadAll: boolean,
  canReadTasks: boolean,
  pageSize = 20,
) {
  // Keep a stable upper boundary across pages so new events cannot shift offsets.
  const snapshotUntil = useMemo(() => activityHistorySnapshot(range.until), [range]);
  const tasks = useActivityTasks(d, canReadTasks);
  const ids = selectedId ? [selectedId] : staffIds;
  const history = useQuery({
    ...staffActivityHistoryQueryOptions(d, {
      ids,
      range,
      snapshotUntil,
      cursor,
      pageSize,
      tasks: canReadTasks ? tasks.data : undefined,
    }),
    enabled: Boolean(selectedId || canReadAll) && (!canReadTasks || tasks.isSuccess),
  });

  return {
    ...history,
    error: (canReadTasks ? tasks.error : null) ?? history.error,
    isPending: !(canReadTasks && tasks.isError) && (history.isPending || (canReadTasks && tasks.isPending)),
    refetch: () => (canReadTasks && tasks.isError ? tasks.refetch() : history.refetch()),
  };
}

import { useQueries } from '@tanstack/react-query';
import { roomQueryOptions } from '@repo/entities/property';
import { isStaffTaskInProgress } from '@repo/entities/task';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import { useActivityTasks } from './use-activity-tasks';
import { queriesLoaded } from '@/shared/lib';

export function useActivityTaskSummary(
  d: CreateTaskDependencies,
  staffId: string | undefined,
  range: { from?: string; until?: string },
  canReadTasks: boolean,
  canReadRooms: boolean,
) {
  const enabled = canReadTasks && Boolean(staffId);
  const tasks = useActivityTasks(d, enabled);
  const owned = tasks.data?.filter((task) => task.ownerStaffId === staffId) ?? [];
  const current = staffId ? owned.filter((task) => isStaffTaskInProgress(task, staffId)) : [];
  const roomIds = [...new Set(current.flatMap((task) => (task.roomId ? [task.roomId] : [])))];
  const rooms = useQueries({
    queries: roomIds.map((id) => ({
      ...roomQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
      enabled: enabled && canReadRooms,
    })),
  });
  // Completed tasks are terminal; updatedAt records their completion transition.
  const completed = owned.filter(
    (task) =>
      task.status === 'completed' &&
      (!range.from || Date.parse(task.updatedAt) >= Date.parse(range.from)) &&
      (!range.until || Date.parse(task.updatedAt) < Date.parse(range.until)),
  );
  return {
    // Data from an earlier load stays on screen when a refresh fails; its toast tells the failure.
    available: enabled && tasks.data !== undefined,
    currentCount: current.length,
    roomCodes: canReadRooms ? rooms.flatMap((query) => (query.data ? [query.data.code] : [])) : [],
    completedCount: completed.length,
    pending: enabled && (tasks.isPending || rooms.some((query) => query.isLoading)),
    error: enabled ? (tasks.error ?? rooms.find((query) => query.error)?.error) : null,
    loaded: queriesLoaded([tasks, ...rooms]),
    retry: () => {
      if (enabled) {
        void tasks.refetch();
        if (canReadRooms) for (const query of rooms) void query.refetch();
      }
    },
  };
}

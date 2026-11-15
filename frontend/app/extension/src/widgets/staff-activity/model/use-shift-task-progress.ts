import { useQuery } from '@tanstack/react-query';
import type { WorkShift } from '@repo/entities/staff';
import { shiftTaskProgressQueryOptions } from '@repo/entities/task';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import { useActivityTasks } from './use-activity-tasks';
import { queriesLoaded } from '@/shared/lib';

export function useShiftTaskProgress(
  d: CreateTaskDependencies,
  staffId: string | undefined,
  shift: WorkShift | null,
  allowed: boolean,
) {
  const enabled = allowed && Boolean(staffId && shift);
  const tasks = useActivityTasks(d, enabled);
  const query = useQuery({
    ...shiftTaskProgressQueryOptions(d, staffId, shift, tasks.data),
    enabled: enabled && tasks.isSuccess,
  });

  return {
    ...query,
    error: (enabled ? tasks.error : null) ?? query.error,
    pending: enabled && !tasks.isError && (tasks.isPending || query.isPending),
    loaded: queriesLoaded([tasks, query]),
    retry: () => (tasks.isError ? tasks.refetch() : query.refetch()),
  };
}

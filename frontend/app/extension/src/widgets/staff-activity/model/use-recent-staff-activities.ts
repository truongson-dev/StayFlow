import type { CreateTaskDependencies } from '@repo/features/create-task';
import { useStaffActivityHistory } from './use-staff-activity-history';

export function useRecentStaffActivities(
  d: CreateTaskDependencies,
  selectedId: string | undefined,
  staffIds: string[],
  range: { from?: string; until?: string },
  enabled: boolean,
  canReadTasks: boolean,
) {
  const history = useStaffActivityHistory(
    d,
    undefined,
    staffIds.filter((id) => id !== selectedId),
    range,
    undefined,
    enabled && Boolean(selectedId),
    canReadTasks,
    2,
  );
  return { ...history, data: history.data?.items };
}

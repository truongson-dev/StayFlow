import { useQuery } from '@tanstack/react-query';
import { taskCollectionQueryOptions, type TaskCollectionDependencies } from '@repo/entities/task';

export function useActivityTasks(dependencies: TaskCollectionDependencies, enabled: boolean) {
  return useQuery({ ...taskCollectionQueryOptions(dependencies), enabled, refetchInterval: 30_000 });
}

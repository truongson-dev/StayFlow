import { useQuery } from '@tanstack/react-query';
import { taskCollectionQueryOptions } from '@repo/entities/task';
import type { CreateTaskDependencies } from '@repo/features/create-task';

export function useTaskCollection(d: CreateTaskDependencies, enabled = true) {
  return useQuery({ ...taskCollectionQueryOptions(d), enabled, refetchInterval: 30_000 });
}

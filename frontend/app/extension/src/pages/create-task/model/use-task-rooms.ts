import { useQuery } from '@tanstack/react-query';
import { roomCollectionQueryOptions } from '@repo/entities/property';
import type { CreateTaskDependencies } from '@repo/features/create-task';

export function useTaskRooms(d: CreateTaskDependencies, enabled: boolean) {
  return useQuery({ ...roomCollectionQueryOptions(d, { active: true }), enabled });
}

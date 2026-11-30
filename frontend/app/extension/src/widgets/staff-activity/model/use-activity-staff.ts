import { useQuery } from '@tanstack/react-query';
import { staffCollectionQueryOptions } from '@repo/entities/staff';
import type { CreateTaskDependencies } from '@repo/features/create-task';

export function useActivityStaff(d: CreateTaskDependencies, enabled: boolean) {
  return useQuery({ ...staffCollectionQueryOptions(d), enabled });
}

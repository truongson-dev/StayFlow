import { useQuery } from '@tanstack/react-query';
import { staffProfileQueryOptions } from '@repo/entities/staff';
import { taskReceivedQueryOptions } from '@repo/entities/task';
import type { CreateTaskDependencies } from '@repo/features/create-task';

export function useTaskOwner(d: CreateTaskDependencies, ownerId: string | null | undefined, enabled: boolean) {
  return useQuery({
    ...staffProfileQueryOptions(d.client, d.sessionScope, d.accommodationId, ownerId ?? ''),
    enabled: enabled && Boolean(ownerId),
  });
}

export function useTaskReceived(d: CreateTaskDependencies, id: string, enabled: boolean) {
  return useQuery({ ...taskReceivedQueryOptions(d, id), enabled });
}

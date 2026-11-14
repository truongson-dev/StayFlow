import { useQueries, useQuery } from '@tanstack/react-query';
import { roomQueryOptions } from '@repo/entities/property';
import { staffNamesQueryOptions } from '@repo/entities/staff';
import type { Task } from '@repo/entities/task';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import { queriesLoaded } from '@/shared/lib';

export function useTaskMetadata(d: CreateTaskDependencies, tasks: Task[], canReadRoom: boolean, canReadStaff: boolean) {
  const roomIds = [...new Set(tasks.flatMap((task) => (task.roomId ? [task.roomId] : [])))].sort();
  const ownerIds = [
    ...new Set(
      tasks.flatMap((task) => [task.ownerStaffId, task.lastEditedByStaffId].filter((id): id is string => Boolean(id))),
    ),
  ].sort();
  const rooms = useQueries({
    queries: roomIds.map((id) => ({
      ...roomQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
      enabled: canReadRoom,
    })),
  });
  const owners = useQuery({ ...staffNamesQueryOptions(d, ownerIds), enabled: canReadStaff && ownerIds.length > 0 });

  return {
    roomCodes: new Map(
      rooms.flatMap((query, index) => (query.data ? [[roomIds[index]!, query.data.code] as const] : [])),
    ),
    ownerNames: owners.data ?? {},
    pending: rooms.some((query) => query.isLoading) || owners.isLoading,
    error: rooms.find((query) => query.error)?.error ?? owners.error,
    /** A failed refresh over room codes and names already shown: the toast alone tells it. */
    loaded: queriesLoaded([...rooms, owners]),
    retry: () => {
      if (canReadRoom) for (const query of rooms) void query.refetch();
      if (canReadStaff && ownerIds.length) void owners.refetch();
    },
  };
}

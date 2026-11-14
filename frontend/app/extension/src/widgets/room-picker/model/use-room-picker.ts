import { useQueries, useQuery } from '@tanstack/react-query';
import {
  floorCollectionQueryOptions,
  roomStatusCollectionQueryOptions,
  roomTypeQueryOptions,
  type Room,
} from '@repo/entities/property';
import type { RegisterReservationDependencies } from '@repo/features/register-reservation';
import { queriesLoaded } from '@/shared/lib';

export function useRoomPicker(
  d: RegisterReservationDependencies,
  rooms: Room[],
  access: { canReadFloor: boolean; canReadType: boolean; canReadStatus: boolean },
) {
  // Read the catalog independently of the room filter so every floor remains selectable.
  const floors = useQuery({ ...floorCollectionQueryOptions(d), enabled: access.canReadFloor });
  const statuses = useQuery({ ...roomStatusCollectionQueryOptions(d), enabled: access.canReadStatus });
  const types = useQueries({
    queries: [...new Set(rooms.map((room) => room.roomTypeId))].map((id) => ({
      ...roomTypeQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
      enabled: access.canReadType,
    })),
  });
  const queries = [floors, statuses, ...types];
  return {
    floors: access.canReadFloor ? [...(floors.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder) : [],
    statuses: new Map(access.canReadStatus ? (statuses.data ?? []).map((status) => [status.id, status]) : []),
    types: new Map(
      access.canReadType ? types.flatMap((query) => (query.data ? [[query.data.id, query.data] as const] : [])) : [],
    ),
    feedback: {
      pending: queries.some((query) => query.isLoading),
      error: queries.find((query) => query.error)?.error,
      loaded: queriesLoaded(queries),
      onRetry: () => {
        for (const query of queries) if (query.isError) void query.refetch();
      },
    },
  };
}

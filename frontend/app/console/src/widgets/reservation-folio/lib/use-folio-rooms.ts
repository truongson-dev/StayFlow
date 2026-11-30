import { useQueries } from '@tanstack/react-query';
import { managedReservationQueryOptions } from '@repo/entities/reservation';
import type { HttpClient } from '@repo/shared/api';
import type { FolioRoomLookup } from './folio-view';

/** The rooms an account covers, read from their stays. A room still loading has no details yet. */
export function useFolioRooms(
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string },
  roomIds: readonly string[],
  can: (permission: string) => boolean,
): FolioRoomLookup {
  const { client, sessionScope, accommodationId } = dependencies;
  const rooms = useQueries({
    queries: roomIds.map((id) => ({
      ...managedReservationQueryOptions(client, sessionScope, accommodationId, id),
      enabled: can('reservation.reservation.read'),
    })),
  });
  return (id) => rooms[roomIds.indexOf(id)]?.data;
}

import { useQueries } from '@tanstack/react-query';
import {
  roomCollectionQueryOptions,
  floorCollectionQueryOptions,
  type Room,
  type Floor,
} from '@repo/entities/property';
import type { UpdateAccommodationDependencies } from '@repo/features/update-accommodation';

export function useHotelMetrics(d: UpdateAccommodationDependencies, canReadRooms: boolean, canReadFloors: boolean) {
  return useQueries({
    queries: [
      { ...roomCollectionQueryOptions(d), enabled: canReadRooms, select: (rooms: Room[]) => rooms.length },
      { ...floorCollectionQueryOptions(d), enabled: canReadFloors, select: (floors: Floor[]) => floors.length },
    ],
  });
}

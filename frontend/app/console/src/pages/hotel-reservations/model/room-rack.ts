import type { Floor, Room, RoomStatus, RoomType } from '@repo/entities/property';
import { managedReservationTiming, type ManagedReservation } from '@repo/entities/reservation';

export type ReservationStatusFilter = 'all' | 'ready' | 'in-house' | 'due-out' | 'overdue' | 'dirty' | 'maintenance';

export interface RackRoom {
  room: Room;
  status: RoomStatus | undefined;
  type: RoomType | undefined;
  floor: Floor | undefined;
  stays: readonly ManagedReservation[];
}

const searchable = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();

/** Join authorized read models only. Missing catalog rows never become invented vacant rooms. */
export function roomRack(
  rooms: readonly Room[],
  stays: readonly ManagedReservation[],
  statuses: readonly RoomStatus[],
  types: readonly RoomType[],
  floors: readonly Floor[],
) {
  const statusById = new Map(statuses.map((status) => [status.id, status]));
  const typeById = new Map(types.map((type) => [type.id, type]));
  const floorById = new Map(floors.map((floor) => [floor.id, floor]));
  const byRoom = new Map<string, ManagedReservation[]>();
  for (const stay of stays) {
    if (stay.status !== 'IN_HOUSE') continue;
    const rows = byRoom.get(stay.roomId) ?? [];
    if (!rows.some((row) => row.id === stay.id)) rows.push(stay);
    byRoom.set(stay.roomId, rows);
  }
  const ids = new Set(rooms.map((room) => room.id));
  return {
    rooms: rooms
      .filter((room) => room.isActive || byRoom.has(room.id))
      .map((room): RackRoom => ({
        room,
        status: statusById.get(room.roomStatusId),
        type: typeById.get(room.roomTypeId),
        floor: floorById.get(room.floorId),
        stays: byRoom.get(room.id) ?? [],
      }))
      .sort(
        (a, b) =>
          (a.floor?.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.floor?.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
          a.room.code.localeCompare(b.room.code, undefined, { numeric: true }),
      ),
    unmatched: stays.filter((stay) => stay.status === 'IN_HOUSE' && !ids.has(stay.roomId)),
  };
}

export function filterStays(
  stays: readonly ManagedReservation[],
  input: {
    query: string;
    roomTypeId: string;
    status: ReservationStatusFilter;
    today: string;
    timeZone: string;
  },
) {
  const words = searchable(input.query).split(/\s+/).filter(Boolean);
  return stays.filter((stay) => {
    if (input.roomTypeId && stay.roomTypeId !== input.roomTypeId) return false;
    const timing = managedReservationTiming(stay, input).kind;
    if (input.status === 'overdue' && timing !== 'overdue') return false;
    if (input.status === 'due-out' && timing !== 'due-out') return false;
    if (input.status === 'in-house' && stay.status !== 'IN_HOUSE') return false;
    if (['ready', 'dirty', 'maintenance'].includes(input.status)) return false;
    const text = searchable(
      [stay.roomCode, stay.code, stay.roomTypeName, ...stay.occupants.map((person) => person.fullName ?? '')].join(' '),
    );
    return words.every((word) => text.includes(word));
  });
}

/** Filtering selects whole rooms, retaining every actual occupant so a result cannot imply false vacancy. */
export function filterRack(rooms: readonly RackRoom[], input: Parameters<typeof filterStays>[1] & { floorId: string }) {
  const words = searchable(input.query).split(/\s+/).filter(Boolean);
  return rooms.filter((entry) => {
    if (input.roomTypeId && entry.room.roomTypeId !== input.roomTypeId) return false;
    if (input.floorId && entry.room.floorId !== input.floorId) return false;
    const physical = entry.status?.code;
    if (input.status === 'ready' && (physical !== 'READY' || entry.stays.length > 0 || !entry.room.isActive))
      return false;
    if (input.status === 'dirty' && physical !== 'DIRTY') return false;
    if (input.status === 'maintenance' && physical !== 'MAINTENANCE') return false;
    if (input.status === 'in-house' && entry.stays.length === 0) return false;
    if (input.status === 'overdue' && !entry.stays.some((stay) => stay.overdue)) return false;
    if (
      input.status === 'due-out' &&
      !entry.stays.some((stay) => managedReservationTiming(stay, input).kind === 'due-out')
    )
      return false;
    const text = searchable(
      [
        entry.room.code,
        entry.type?.name ?? '',
        ...entry.stays.flatMap((stay) => [stay.code, ...stay.occupants.map((person) => person.fullName ?? '')]),
      ].join(' '),
    );
    return words.every((word) => text.includes(word));
  });
}

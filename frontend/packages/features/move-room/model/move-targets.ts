import type { RoomAvailability } from '@repo/entities/booking';

/** The room a stay moves out of: its room and room type. */
export interface MovingRoom {
  roomId: string | null;
  roomTypeId: string;
  occupants?: readonly { ageGroup: 'ADULT' | 'CHILD' }[];
}

/** Destination rooms of one room type, in the backend's availability order. */
export interface MoveTargetGroup {
  roomTypeId: string;
  /** The stay's own room type: a like-for-like move that keeps the rate. */
  current: boolean;
  rooms: RoomAvailability[];
}

/**
 * B39/C19, like OPERA's room move: a stay moves into a room that is free until its check-out (`available`), clean
 * (`READY`) and not the room it is in. B89: grouped by room type, the stay's own type first (a like-for-like move is
 * the usual one), then the other types in the order the backend lists their rooms.
 */
export interface MoveCapacity {
  id: string;
  maxAdult: number;
  maxChildren: number;
}

export function moveTargets(
  availability: readonly RoomAvailability[],
  room: MovingRoom,
  roomTypes: readonly MoveCapacity[] = [],
): MoveTargetGroup[] {
  const groups = new Map<string, MoveTargetGroup>();
  for (const item of availability) {
    if (!item.available || item.statusCode !== 'READY' || item.roomId === room.roomId) continue;
    const capacity = roomTypes.find((type) => type.id === item.roomTypeId);
    if (capacity && room.occupants) {
      const adults = room.occupants.filter((person) => person.ageGroup === 'ADULT').length;
      const children = room.occupants.length - adults;
      if (adults > capacity.maxAdult || children > capacity.maxChildren) continue;
    }
    const group = groups.get(item.roomTypeId);
    if (group) group.rooms.push(item);
    else
      groups.set(item.roomTypeId, {
        roomTypeId: item.roomTypeId,
        current: item.roomTypeId === room.roomTypeId,
        rooms: [item],
      });
  }
  const list = [...groups.values()];
  return [...list.filter((group) => group.current), ...list.filter((group) => !group.current)];
}

/**
 * Re-rating is only a question when the destination is another room type: a same-type move keeps the stay's prices,
 * so `rerate` is never sent for it.
 */
export function moveRerateApplies(target: Pick<RoomAvailability, 'roomTypeId'> | undefined, room: MovingRoom) {
  return !!target && target.roomTypeId !== room.roomTypeId;
}

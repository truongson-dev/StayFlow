import { ageOn, checkInSelection, type Occupant } from './manual-person';
import {
  canCheckInBookingRoom,
  type BookingDetail,
  type BookerInput,
  type RoomAvailability,
} from '@repo/entities/booking';
import { usableIdentities, type ReceptionCheckinGroup } from '@repo/entities/guest';

/** Never guess a booking from a declaration code or representative name. Reception chooses it explicitly. */
export function arrivalRooms(booking: BookingDetail) {
  return booking.rooms.filter((room) => canCheckInBookingRoom(booking, room));
}

/** The rooms a guest can be received into right now: free for the stay and cleaned. */
export const readyRooms = (rooms: readonly RoomAvailability[]) =>
  rooms.filter((room) => room.available && room.statusCode === 'READY');

/**
 * Whether the room a booking already holds can take its guest now. Availability is read for no booking in particular,
 * so that booking's own hold shows as `BOOKED`; a check-in sets it aside (`CheckInRoomService`) and refuses anything
 * else, which the backend stays authoritative on. False for a room the list does not show.
 */
export function heldRoomReady(rooms: readonly RoomAvailability[], roomId: string) {
  const room = rooms.find((item) => item.roomId === roomId);
  return room?.statusCode === 'READY' && room.reasons.every((reason) => reason === 'BOOKED');
}

/** Reuse the declared representative for a walk-in; do not silently substitute a companion. */
export function declaredBooker(value: ReceptionCheckinGroup): BookerInput | null {
  const representative = value.group.people.find((person) => person.role === 'REPRESENTATIVE');
  if (!representative?.person || representative.purged || usableIdentities(value).length === 0) return null;
  if (representative.guestId) return { bookerGuestId: representative.guestId };
  const { fullName, phone, email } = representative.person;
  return { booker: { fullName, ...(phone ? { phone } : {}), ...(email ? { email } : {}) } };
}

/** Folder membership is a presentation of persisted assignment, never a local merge of guest groups. */
export function arrivalFolders(value: ReceptionCheckinGroup) {
  const available = new Set(usableIdentities(value).map((person) => person.id));
  return [
    { key: 'waiting' as const, people: value.group.people.filter((person) => available.has(person.id)) },
    {
      key: 'assigned' as const,
      people: value.group.people.filter((person) => person.bookingId || person.reservationId),
    },
    {
      key: 'unavailable' as const,
      people: value.group.people.filter(
        (person) => !available.has(person.id) && !person.bookingId && !person.reservationId,
      ),
    },
  ];
}

/** The desk's persisted group progress. Completion follows the backend lifecycle, never a local empty-list guess. */
export function arrivalProgress(value: ReceptionCheckinGroup) {
  const folders = arrivalFolders(value);
  const waiting = folders.find((folder) => folder.key === 'waiting')?.people.length ?? 0;
  const assigned = folders.find((folder) => folder.key === 'assigned')?.people.length ?? 0;
  const unavailable = folders.find((folder) => folder.key === 'unavailable')?.people.length ?? 0;
  const total = value.group.people.length;
  // The backend closes a group once every non-purged identity has a reservation; purged identities are not arrivals.
  const receivable = value.group.people.filter((person) => !person.purged).length;
  const received = value.group.people.filter((person) => !person.purged && person.reservationId).length;
  return {
    folders,
    waiting,
    assigned,
    unavailable,
    total,
    receivable,
    received,
    complete: receivable > 0 && value.group.status === 'USED' && received === receivable,
  };
}

export function assignedStays(value: ReceptionCheckinGroup) {
  const stays = new Map<
    string,
    { reservationId: string; bookingId: string | null; people: ReceptionCheckinGroup['group']['people'] }
  >();
  for (const person of value.group.people) {
    if (!person.reservationId) continue;
    const stay = stays.get(person.reservationId) ?? {
      reservationId: person.reservationId,
      bookingId: person.bookingId,
      people: [],
    };
    stay.people.push(person);
    stays.set(person.reservationId, stay);
  }
  return [...stays.values()];
}

/** Remove people assigned elsewhere since the selection was made, preserving representative order. */
export function declaredSelection(
  value: ReceptionCheckinGroup | undefined,
  selected: readonly string[],
  today: string,
  limits: { maxAdult: number; maxChildren: number } | null,
) {
  const available = value ? usableIdentities(value) : [];
  const people = [...new Set(selected)].flatMap((id) => {
    const person = available.find((item) => item.id === id);
    return person ? [person] : [];
  });
  const occupants: Occupant[] = people.map((person) => ({
    key: person.id,
    kind: 'identity',
    identityId: person.id,
    name: person.person?.fullName ?? '',
    age: person.person?.dateOfBirth ? ageOn(person.person.dateOfBirth, today) : null,
    ageGroup: person.ageGroup,
  }));
  return { people, ...checkInSelection(occupants, limits) };
}

/** Keep the draft intact on conflicts, but never submit empty rooms or silently drop assigned guests. */
export function walkInDraft(
  group: ReceptionCheckinGroup | undefined,
  selected: readonly string[],
  assignments: Readonly<Record<string, readonly string[]>>,
  available: readonly { roomId: string; roomTypeId: string; available: boolean; statusCode: string }[],
  types: readonly { id: string; maxAdult: number; maxChildren: number }[],
  today: string,
) {
  const rooms = selected
    .filter((id) => (assignments[id]?.length ?? 0) > 0)
    .map((roomId) => {
      const room = available.find((item) => item.roomId === roomId);
      const limits = types.find((item) => item.id === room?.roomTypeId);
      const requested = assignments[roomId] ?? [];
      const selection = declaredSelection(group, requested, today, limits ?? null);
      return {
        roomId,
        people: selection.people.map((person) => ({ identityId: person.id })),
        ready:
          !!room?.available &&
          room.statusCode === 'READY' &&
          selection.ready &&
          selection.people.length === requested.length,
      };
    });
  const ids = rooms.flatMap((room) => room.people.map((person) => person.identityId));
  return {
    rooms,
    peopleCount: ids.length,
    ignoredRooms: selected.length - rooms.length,
    ready: rooms.length > 0 && rooms.every((room) => room.ready) && new Set(ids).size === ids.length,
  };
}

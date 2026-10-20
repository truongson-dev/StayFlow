import type { Reservation } from './reservation.schema';

/** Room snapshots can fall back to scheduled arrivals or ended history. */
export function isCurrentRoomStay(stay: Reservation | undefined, roomId: string, now: number): boolean {
  return Boolean(
    stay &&
    stay.roomId === roomId &&
    Date.parse(stay.expiresAt) > now &&
    (stay.startsAt == null || Date.parse(stay.startsAt) <= now),
  );
}

import type { Notification } from './notification';

/** Backend push TTL of a hand-over: it is due at the desk, so an older unread one no longer pops up. */
export const GUEST_QR_HAND_OVER_MS = 12 * 60 * 60_000;

/** A stay checked in by the reader whose guest QR is still to be handed over; never the credential itself. */
export interface GuestQrHandOver {
  notificationId: string;
  reservationId: string;
  roomCode: string;
  guestName: string | null;
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * Unread `GUEST_QR_READY` items still within the hand-over window, oldest first so a walk-in's rooms come in check-in
 * order; one per stay. Items without the stay in `params` are skipped.
 */
export function pendingGuestQrHandOvers(items: readonly Notification[], now: number): GuestQrHandOver[] {
  const seen = new Set<string>();
  return items
    .filter(
      (item) =>
        item.kind === 'GUEST_QR_READY' &&
        item.readAt === null &&
        now - Date.parse(item.createdAt) < GUEST_QR_HAND_OVER_MS,
    )
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id))
    .flatMap((item) => {
      const reservationId = text(item.params?.reservationId);
      const roomCode = text(item.params?.roomCode);
      if (!reservationId || !roomCode || seen.has(reservationId)) return [];
      seen.add(reservationId);
      return [{ notificationId: item.id, reservationId, roomCode, guestName: text(item.params?.guestName) }];
    });
}

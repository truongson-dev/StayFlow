import type { NightAuditItem } from '@repo/entities/report';

/** Preserve real provenance: native stays never become a fabricated Booking link. */
export function auditReference(
  item: NightAuditItem,
): { kind: 'reservation' | 'booking'; id: string; code: string | undefined } | undefined {
  if (item.reservationId)
    return { kind: 'reservation', id: item.reservationId, code: item.reservationCode ?? undefined };
  if (item.bookingId && item.bookingCode) return { kind: 'booking', id: item.bookingId, code: item.bookingCode };
  return undefined;
}

export function auditItemKey(item: NightAuditItem): string {
  return [item.kind, item.roomId, item.reservationId, item.bookingId, item.referenceId]
    .map((value) => value ?? '')
    .join(':');
}

/** Older servers have unknown coverage; an absent flag is never proof that history is complete. */
export function auditCoverageState(complete: boolean | undefined): 'complete' | 'incomplete' | 'unknown' {
  return complete === true ? 'complete' : complete === false ? 'incomplete' : 'unknown';
}

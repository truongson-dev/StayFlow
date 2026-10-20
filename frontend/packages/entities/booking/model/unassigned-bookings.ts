import type { TapeChartSegment } from './booking.schema';
import { tapeSegmentId, tapeStatus } from './tape-status';

export interface UnassignedBookingGroup {
  id: string;
  segments: readonly TapeChartSegment[];
}

/**
 * An unassigned booking occupies one calendar bar, with its room count. Keep exact stay windows, drawable states
 * and guest identities separate: combining them could imply a longer stay or disclose a different guest's name.
 * Call only for the unassigned collection; assigned/moved room pieces remain individual resource reservations.
 */
export function groupUnassignedBookings(segments: readonly TapeChartSegment[]): UnassignedBookingGroup[] {
  const groups = new Map<string, Map<string, TapeChartSegment>>();
  for (const segment of segments) {
    const status = tapeStatus(segment);
    if (!status) continue;
    const source = segment.guestNameSource ?? (segment.guestName === null ? 'NONE' : 'BOOKER');
    const key = JSON.stringify([
      segment.bookingId,
      segment.checkIn,
      segment.checkOut,
      status,
      source,
      source === 'BOOKER' || source === 'OCCUPANT' ? segment.guestName : null,
    ]);
    const members = groups.get(key) ?? new Map<string, TapeChartSegment>();
    members.set(tapeSegmentId(segment), segment);
    groups.set(key, members);
  }
  return [...groups.values()].map((members) => ({
    // An opaque member id remains stable under source reordering and never puts a guest name into a DOM key.
    id: [...members.keys()].sort()[0]!,
    segments: [...members.values()],
  }));
}

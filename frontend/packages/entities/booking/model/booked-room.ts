import { zonedDate } from '@repo/shared/lib';
import type { TapeChartSegment } from './booking.schema';

/** A confirmed, unarrived room promised for the hotel's current calendar day. */
export function bookedRoomToday(segments: readonly TapeChartSegment[], today: string, timeZone: string) {
  return segments
    .filter(
      (segment) =>
        segment.status === 'CONFIRMED' &&
        segment.roomStatus === 'PENDING' &&
        zonedDate(segment.checkIn, timeZone) <= today &&
        today < zonedDate(segment.checkOut, timeZone),
    )
    .sort((a, b) => Date.parse(a.checkIn) - Date.parse(b.checkIn))[0];
}

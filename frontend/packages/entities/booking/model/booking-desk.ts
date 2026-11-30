import type { BookingSummary } from './booking.schema';

/** Earliest scheduled arrivals first; equal check-in instants retain the server order. */
export function sortBookingsByCheckIn<T extends Pick<BookingSummary, 'checkIn'>>(bookings: readonly T[]): T[] {
  return [...bookings].sort((a, b) => Date.parse(a.checkIn) - Date.parse(b.checkIn));
}

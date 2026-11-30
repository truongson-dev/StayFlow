import type { BookingDetail } from './booking.schema';

/**
 * B14: a guest's QR expires at the check-out it was issued for. Once an in-house booking moves its check-out later,
 * each room still in house needs a new QR; any other save needs none.
 */
export function roomsNeedingNewQr(before: BookingDetail, saved: BookingDetail): BookingDetail['rooms'] {
  if (before.status !== 'CHECKED_IN' || Date.parse(saved.checkOut) <= Date.parse(before.checkOut)) return [];
  return saved.rooms.filter((room) => room.status === 'IN_HOUSE' && room.reservationId);
}

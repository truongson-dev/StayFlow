import { expect, it } from 'vitest';
import type { BookingDetail } from './booking.schema';
import { roomsNeedingNewQr } from './extended-stay';

const room = (id: string, status: BookingDetail['rooms'][number]['status'], reservationId: string | null) =>
  ({ id, status, reservationId }) as BookingDetail['rooms'][number];
const booking = (status: BookingDetail['status'], checkOut: string, rooms: BookingDetail['rooms'] = []) =>
  ({ status, checkOut, rooms }) as unknown as BookingDetail;

it('asks a new QR only for rooms still in house once an in-house stay is extended', () => {
  const before = booking('CHECKED_IN', '2026-10-05T05:00:00Z');
  const rooms = [room('a', 'IN_HOUSE', 'r-a'), room('b', 'CHECKED_OUT', 'r-b'), room('c', 'PENDING', null)];
  expect(roomsNeedingNewQr(before, booking('CHECKED_IN', '2026-10-07T05:00:00Z', rooms)).map((it) => it.id)).toEqual([
    'a',
  ]);
});

it('asks none when the check-out did not move later or the booking is not in house', () => {
  const rooms = [room('a', 'IN_HOUSE', 'r-a')];
  const before = booking('CHECKED_IN', '2026-10-05T05:00:00Z');
  expect(roomsNeedingNewQr(before, booking('CHECKED_IN', '2026-10-05T05:00:00Z', rooms))).toEqual([]);
  expect(roomsNeedingNewQr(before, booking('CHECKED_IN', '2026-10-04T05:00:00Z', rooms))).toEqual([]);
  expect(
    roomsNeedingNewQr(
      booking('CONFIRMED', '2026-10-05T05:00:00Z'),
      booking('CONFIRMED', '2026-10-07T05:00:00Z', rooms),
    ),
  ).toEqual([]);
});

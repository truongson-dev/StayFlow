import { expect, it } from 'vitest';
import { notificationSchema } from '@repo/entities/notification';
import { guestQrQueue } from './use-guest-qr-hand-over';

const now = Date.parse('2026-10-06T08:00:00Z');
const handOver = (id: string, reservationId: string, roomCode: string, createdAt: string) =>
  notificationSchema.parse({
    id,
    kind: 'GUEST_QR_READY',
    requestId: null,
    title: 'Mã QR cho khách đã sẵn sàng',
    body: `Phòng ${roomCode}`,
    params: { reservationId, bookingId: 'b-1', roomCode },
    createdAt,
    readAt: null,
    pushStatus: 'DONE',
  });
const items = [
  handOver('n-2', 'stay-2', '102', '2026-10-06T07:59:01Z'),
  handOver('n-1', 'stay-1', '101', '2026-10-06T07:59:00Z'),
];

it('steps through a walk-in in check-in order', () => {
  expect(guestQrQueue(items, now, new Set(), new Set()).map((item) => item.roomCode)).toEqual(['101', '102']);
});

it('moves past an answered hand-over before the inbox refreshes', () => {
  expect(guestQrQueue(items, now, new Set(['n-1']), new Set()).map((item) => item.roomCode)).toEqual(['102']);
});

it('keeps closed hand-overs hidden until they are shown again', () => {
  expect(guestQrQueue(items, now, new Set(), new Set(['n-1', 'n-2']))).toEqual([]);
});

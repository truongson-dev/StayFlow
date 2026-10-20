import { describe, expect, it } from 'vitest';
import { notificationSchema, type Notification } from './notification';
import { GUEST_QR_HAND_OVER_MS, pendingGuestQrHandOvers } from './guest-qr-hand-over';

const now = Date.parse('2026-10-06T08:00:00Z');
const handOver = (id: string, createdAt: string, params: Record<string, string> | null, readAt: string | null = null) =>
  notificationSchema.parse({
    id,
    kind: 'GUEST_QR_READY',
    requestId: null,
    title: 'Mã QR cho khách đã sẵn sàng',
    body: 'Phòng 101',
    params,
    createdAt,
    readAt,
    pushStatus: 'DONE',
  });
const stay = (reservationId: string, roomCode: string, guestName?: string) => ({
  reservationId,
  bookingId: 'b-1',
  roomCode,
  ...(guestName === undefined ? {} : { guestName }),
});

describe('pending guest QR hand-overs', () => {
  it('lists unread hand-overs oldest first, one per stay, with the room and guest only', () => {
    const items: Notification[] = [
      handOver('n-2', '2026-10-06T07:59:00Z', stay('stay-2', '102')),
      handOver('n-1', '2026-10-06T07:58:00Z', stay('stay-1', '101', ' Nguyễn Văn An ')),
      handOver('n-1-again', '2026-10-06T07:59:30Z', stay('stay-1', '101', 'Nguyễn Văn An')),
    ];
    expect(pendingGuestQrHandOvers(items, now)).toEqual([
      { notificationId: 'n-1', reservationId: 'stay-1', roomCode: '101', guestName: 'Nguyễn Văn An' },
      { notificationId: 'n-2', reservationId: 'stay-2', roomCode: '102', guestName: null },
    ]);
  });

  it('skips read, lapsed, malformed and other notifications', () => {
    const lapsed = new Date(now - GUEST_QR_HAND_OVER_MS).toISOString();
    const items: Notification[] = [
      handOver('read', '2026-10-06T07:59:00Z', stay('stay-1', '101'), '2026-10-06T07:59:30Z'),
      handOver('lapsed', lapsed, stay('stay-2', '102')),
      handOver('legacy', '2026-10-06T07:59:00Z', null),
      handOver('no-room', '2026-10-06T07:59:00Z', { reservationId: 'stay-3', roomCode: ' ' }),
      notificationSchema.parse({
        id: 'shift',
        kind: 'WORK_SHIFT_ENDING',
        requestId: null,
        title: 'Shift',
        body: 'Ending',
        params: { reservationId: 'stay-4', roomCode: '104' },
        createdAt: '2026-10-06T07:59:00Z',
        readAt: null,
        pushStatus: 'DONE',
      }),
    ];
    expect(pendingGuestQrHandOvers(items, now)).toEqual([]);
  });

  it('accepts only a sourceless hand-over', () => {
    expect(
      notificationSchema.safeParse({ ...handOver('n', '2026-10-06T07:59:00Z', stay('s', '101')), requestId: 'task' })
        .success,
    ).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import type { TapeChartSegment as TapeSegment } from '@repo/entities/booking';
import { tapeBoard } from './tape';
import { tapeChartSchema } from '@repo/entities/booking';

const message = (value: { key: string }) => `«${value.key}»`;
const clock = { today: '2026-09-25', now: new Date('2026-09-25T01:00:00Z') };

const segment = (overrides: Partial<TapeSegment>): TapeSegment => ({
  bookingId: 'b-1',
  bookingRoomId: 'br-1',
  code: 'BK-0001',
  guestName: 'Nguyễn Văn A',
  roomTypeId: 'rt-1',
  // 23:30 in Ho Chi Minh City on 25 September; the next morning is the 27th there.
  checkIn: '2026-09-25T16:30:00Z',
  checkOut: '2026-09-27T03:00:00Z',
  status: 'CONFIRMED',
  roomStatus: 'PENDING',
  guestNameSource: 'OCCUPANT',
  ...overrides,
  businessStates: overrides.businessStates ?? [],
});

describe('tape board', () => {
  it('maps stays to hotel business dates and remembers each segment booking', () => {
    const data = tapeChartSchema.parse({
      from: '2026-09-25',
      to: '2026-10-08',
      rooms: [
        {
          roomId: 'r-1',
          roomCode: '101',
          roomTypeId: 'rt-1',
          statusCode: 'READY',
          isActive: true,
          businessStates: [],
          segments: [segment({}), segment({ bookingRoomId: 'br-2', status: 'CANCELLED' })],
          outOfOrder: [{ from: '2026-09-28T03:00:00Z', to: null }],
        },
        {
          roomId: 'r-2',
          roomCode: '102',
          roomTypeId: 'rt-1',
          statusCode: 'READY',
          isActive: false,
          businessStates: [],
          segments: [],
          outOfOrder: [],
        },
      ],
      unassigned: [
        segment({ bookingId: 'b-3', bookingRoomId: 'br-3', guestName: null, guestNameSource: 'NONE', status: 'HOLD' }),
      ],
    });
    const board = tapeBoard(data, 'Asia/Ho_Chi_Minh', { message, roomType: (id) => `type ${id}` }, clock);
    expect(board.rooms).toEqual([
      {
        id: 'r-1',
        roomTypeId: 'rt-1',
        code: '101',
        typeLabel: 'type rt-1',
        segments: [
          {
            id: 'br-1@2026-09-25T16:30:00Z',
            label: 'Nguyễn Văn A',
            // R7-11: what a one-night bar shows instead.
            shortLabel: 'N.V. A',
            note: '«Khách ở phòng»',
            detail: 'BK-0001',
            shortDetail: '#0001',
            checkIn: '2026-09-25',
            checkOut: '2026-09-27',
            tone: 'upcoming',
          },
        ],
        // R5-20: the out-of-order block, still open.
        outOfOrder: [{ from: '2026-09-28' }],
      },
    ]);
    expect(board.unassigned.map((item) => [item.label, item.unnamed, item.detail, item.tone])).toEqual([
      ['«Chưa có tên khách»', true, 'BK-0001', 'tentative'],
    ]);
    expect(board.targetOf.get('br-3@2026-09-25T16:30:00Z')).toEqual({ kind: 'booking', bookingId: 'b-3' });
  });

  it('draws a stay moved between rooms in each room it used, both pieces opening the same booking (B77)', () => {
    const room = (roomId: string, segments: TapeSegment[]) => ({
      roomId,
      roomCode: roomId,
      roomTypeId: 'rt-1',
      statusCode: 'READY',
      isActive: true,
      businessStates: [],
      segments,
      outOfOrder: [],
    });
    const moveAt = '2026-09-26T03:00:00Z';
    const data = tapeChartSchema.parse({
      from: '2026-09-25',
      to: '2026-10-08',
      rooms: [
        room('r-1', [segment({ checkOut: moveAt, roomStatus: 'CHECKED_OUT', status: 'CHECKED_IN' })]),
        room('r-2', [segment({ checkIn: moveAt, roomStatus: 'IN_HOUSE', status: 'CHECKED_IN' })]),
      ],
      unassigned: [],
    });
    const board = tapeBoard(data, 'Asia/Ho_Chi_Minh', { message, roomType: () => undefined }, clock);
    const pieces = board.rooms.flatMap((item) => item.segments);
    expect(pieces.map((item) => [item.checkIn, item.checkOut, item.tone])).toEqual([
      ['2026-09-25', '2026-09-26', 'finished'],
      ['2026-09-26', '2026-09-27', 'active'],
    ]);
    expect(new Set(pieces.map((item) => item.id)).size).toBe(2);
    expect(pieces.map((item) => board.targetOf.get(item.id))).toEqual([
      { kind: 'booking', bookingId: 'b-1' },
      { kind: 'booking', bookingId: 'b-1' },
    ]);
  });

  it('names a bar by its guest, marks a standing-in booker and says a purged name is gone (C01)', () => {
    const data = tapeChartSchema.parse({
      from: '2026-09-25',
      to: '2026-10-08',
      rooms: [],
      unassigned: [
        segment({ bookingRoomId: 'br-1', guestName: 'Công ty Hoàng Gia', guestNameSource: 'BOOKER' }),
        segment({ bookingRoomId: 'br-2', guestName: null, guestNameSource: 'ANONYMISED', roomStatus: 'CHECKED_OUT' }),
      ],
    });
    const board = tapeBoard(data, 'Asia/Ho_Chi_Minh', { message, roomType: () => undefined }, clock);
    expect(board.unassigned.map(({ label, note, unnamed, detail }) => ({ label, note, unnamed, detail }))).toEqual([
      { label: 'Công ty Hoàng Gia', note: '«Người đặt»', unnamed: undefined, detail: 'BK-0001' },
      { label: '«Đã xóa»', note: undefined, unnamed: true, detail: 'BK-0001' },
    ]);
  });

  it('keeps an overdue in-house stay on the board through today, marked beside its code (R6-web-03)', () => {
    const data = tapeChartSchema.parse({
      from: '2026-10-05',
      to: '2026-10-18',
      rooms: [
        {
          roomId: 'r-1',
          roomCode: '101',
          roomTypeId: 'rt-1',
          statusCode: 'OCCUPIED',
          isActive: true,
          businessStates: ['OVERDUE'],
          segments: [
            segment({
              status: 'CHECKED_IN',
              roomStatus: 'IN_HOUSE',
              checkIn: '2026-10-03T07:00:00Z',
              checkOut: '2026-10-05T05:00:00Z',
            }),
          ],
          outOfOrder: [],
        },
      ],
      unassigned: [],
    });
    const board = tapeBoard(
      data,
      'Asia/Ho_Chi_Minh',
      { message, roomType: () => undefined },
      { today: '2026-10-05', now: new Date('2026-10-05T10:00:00Z') },
    );
    expect(board.rooms[0]?.segments[0]).toMatchObject({
      checkIn: '2026-10-03',
      checkOut: '2026-10-06',
      tone: 'active',
      detail: 'BK-0001 · «Quá giờ trả phòng»',
      attention: '«Quá giờ trả phòng»',
    });
  });
  it('routes native stays by real reservation and leaves permission-redacted occupancy static', () => {
    const native = {
      reservationId: 'stay-1',
      code: 'ABCDE123',
      guestName: 'Trần Thị Mai',
      guestNameSource: 'OCCUPANT',
      roomTypeId: 'rt-1',
      checkIn: '2026-09-24T03:00:00Z',
      checkOut: '2026-09-25T00:00:00Z',
      status: 'IN_HOUSE',
      roomStatus: 'IN_HOUSE',
      overdue: true,
      historyComplete: true,
    };
    const data = tapeChartSchema.parse({
      from: '2026-09-25',
      to: '2026-10-01',
      unassigned: [],
      rooms: [
        {
          roomId: 'r-1',
          roomCode: '101',
          roomTypeId: 'rt-1',
          statusCode: 'OCCUPIED',
          isActive: true,
          businessStates: [],
          segments: [],
          reservationSegments: [
            native,
            { ...native, reservationId: null, code: null, guestName: null, guestNameSource: 'NONE' },
          ],
          outOfOrder: [],
        },
      ],
    });
    const board = tapeBoard(data, 'Asia/Ho_Chi_Minh', { message, roomType: () => undefined }, clock);
    const [named, anonymous] = board.rooms[0]!.segments;
    expect(named).toMatchObject({
      label: 'Trần Thị Mai',
      detail: 'ABCDE123',
      tone: 'active',
      readOnly: false,
      checkOut: '2026-09-26',
      attention: '«Quá giờ trả phòng»',
    });
    expect(board.targetOf.get(named!.id)).toEqual({ kind: 'reservation', reservationId: 'stay-1' });
    expect(anonymous).toMatchObject({ unnamed: true, readOnly: true });
    expect(anonymous!.detail).toBeUndefined();
    expect(board.targetOf.get(anonymous!.id)).toEqual({ kind: 'static' });
    expect(new Set(board.rooms[0]!.segments.map(({ id }) => id)).size).toBe(2);
  });

  it('keeps native moved spans on inactive rooms and distinct from booking identifiers', () => {
    const native = {
      reservationId: 'br-1',
      code: 'ABCDE123',
      guestName: null,
      guestNameSource: 'ANONYMISED',
      roomTypeId: 'rt-1',
      checkIn: '2026-09-25T16:30:00Z',
      checkOut: '2026-09-27T03:00:00Z',
      status: 'IN_HOUSE',
      roomStatus: 'CHECKED_OUT',
      overdue: false,
      historyComplete: true,
    };
    const data = tapeChartSchema.parse({
      from: '2026-09-25',
      to: '2026-10-01',
      unassigned: [],
      rooms: [
        {
          roomId: 'r-1',
          roomCode: '101',
          roomTypeId: 'rt-1',
          statusCode: 'DIRTY',
          isActive: false,
          businessStates: [],
          segments: [segment({})],
          reservationSegments: [native],
        },
      ],
    });
    const board = tapeBoard(data, 'Asia/Ho_Chi_Minh', { message, roomType: () => undefined }, clock);
    const [booking, moved] = board.rooms[0]!.segments;
    expect(board.targetOf.get(booking!.id)).toEqual({ kind: 'booking', bookingId: 'b-1' });
    expect(board.targetOf.get(moved!.id)).toEqual({ kind: 'reservation', reservationId: 'br-1' });
    expect(moved).toMatchObject({ label: '«Đã xóa»', unnamed: true, tone: 'finished' });
    expect(moved!.id).not.toBe(booking!.id);
  });
});

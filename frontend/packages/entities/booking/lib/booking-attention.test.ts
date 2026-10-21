import { describe, expect, it } from 'vitest';
import { tapeChartSchema } from '../model/booking.schema';
import { filterBookingAttention } from './booking-attention';

const segment = (id: string, states: string[]) => ({
  bookingId: `booking-${id}`,
  bookingRoomId: `booking-room-${id}`,
  code: id.toUpperCase(),
  guestName: null,
  roomTypeId: 'type',
  checkIn: '2026-11-11T07:00:00Z',
  checkOut: '2026-11-12T05:00:00Z',
  status: 'CONFIRMED' as const,
  roomStatus: 'PENDING' as const,
  businessStates: states,
});
const room = (id: string, segments: ReturnType<typeof segment>[], isActive = true) => ({
  roomId: id,
  roomCode: id,
  roomTypeId: 'type',
  statusCode: 'READY',
  isActive,
  businessStates: [...new Set(segments.flatMap((item) => item.businessStates))],
  segments,
});
const chart = tapeChartSchema.parse({
  from: '2026-11-11',
  to: '2026-11-24',
  unassigned: [
    {
      bookingId: 'unassigned-booking',
      bookingRoomId: 'unassigned-room',
      code: 'UNASSIGNED',
      guestName: null,
      roomTypeId: 'type',
      checkIn: '2026-11-11T07:00:00Z',
      checkOut: '2026-11-12T05:00:00Z',
      status: 'CONFIRMED',
      roomStatus: 'PENDING',
      businessStates: ['RESERVED'],
    },
  ],
  rooms: [
    room('wait', [segment('wait', ['RESERVED'])]),
    room('arrive', [segment('arrive', ['ARRIVING'])]),
    room('both', [segment('both-wait', ['RESERVED']), segment('both-arrive', ['ARRIVING'])]),
    room('gone', [segment('gone', ['RESERVED'])], false),
    room('other', [segment('other', ['OVERDUE'])]),
  ],
});

describe('backend room business-state presets', () => {
  it('selects active booking rows by the row-level server state', () => {
    expect(filterBookingAttention(chart, 'RESERVED').rooms.map((r) => r.roomId)).toEqual(['wait', 'both']);
    expect(filterBookingAttention(chart, 'ARRIVING').rooms.map((r) => r.roomId)).toEqual(['arrive', 'both']);
  });
  it('keeps only matching stays, includes unassigned rows, and leaves the normal chart untouched', () => {
    const selected = filterBookingAttention(chart, 'RESERVED');
    expect(selected.rooms[0]?.segments.map((item) => item.bookingRoomId)).toEqual(['booking-room-wait']);
    expect(selected.rooms[1]?.segments.map((item) => item.bookingRoomId)).toEqual(['booking-room-both-wait']);
    expect(selected.unassigned.map((item) => item.bookingRoomId)).toEqual(['unassigned-room']);
    expect(filterBookingAttention(chart)).toBe(chart);
    expect(chart.rooms).toHaveLength(5);
    expect(chart.unassigned).toHaveLength(1);
    expect(filterBookingAttention({ ...chart, rooms: [] }, 'ARRIVING').rooms).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import type { TapeChartSegment } from './booking.schema';
import { groupUnassignedBookings } from './unassigned-bookings';

const stay = (bookingRoomId: string, changes: Partial<TapeChartSegment> = {}): TapeChartSegment => ({
  bookingId: 'group',
  bookingRoomId,
  code: 'BK26-0028',
  guestName: 'Đoàn trải nghiệm',
  guestNameSource: 'BOOKER',
  roomTypeId: 'deluxe',
  checkIn: '2026-10-22T07:00:00Z',
  checkOut: '2026-10-24T05:00:00Z',
  status: 'CONFIRMED',
  roomStatus: 'PENDING',
  businessStates: [],
  ...changes,
});

describe('unassigned booking groups', () => {
  it('shows four unassigned rooms as one booking without losing types or duplicating repeated source rows', () => {
    const rooms = [stay('2'), stay('1'), stay('3', { roomTypeId: 'suite' }), stay('4', { roomTypeId: 'superior' })];
    const result = groupUnassignedBookings([...rooms, rooms[0]!]);
    expect(result).toHaveLength(1);
    expect(result[0]?.segments.map((room) => room.roomTypeId)).toEqual(['deluxe', 'deluxe', 'suite', 'superior']);
    expect(groupUnassignedBookings([...rooms].reverse())[0]?.id).toBe(result[0]?.id);
    expect(rooms.map((room) => room.bookingRoomId)).toEqual(['2', '1', '3', '4']);
  });

  it('never combines separate bookings merely because their guest, dates and room type match', () => {
    expect(groupUnassignedBookings([stay('1'), stay('2', { bookingId: 'another' })])).toHaveLength(2);
  });

  it('preserves separate time windows, drawable states and guest identities rather than inventing one stay', () => {
    const groups = groupUnassignedBookings([
      stay('1'),
      stay('2', { checkOut: '2026-10-25T05:00:00Z' }),
      stay('3', { status: 'HOLD' }),
      stay('4', { guestName: 'Another person' }),
      stay('5', { guestName: null, guestNameSource: 'ANONYMISED' }),
      stay('6', { roomStatus: 'CANCELLED' }),
      stay('7', { roomStatus: 'NO_SHOW' }),
    ]);
    expect(groups).toHaveLength(5);
    expect(groups.flatMap((group) => group.segments.map((room) => room.bookingRoomId))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    expect(groups.every((group) => !group.id.includes('person') && !group.id.includes('Đoàn'))).toBe(true);
  });

  it('groups waiting rooms of a partly checked-in booking as confirmed and retains only the remaining rooms', () => {
    const groups = groupUnassignedBookings([stay('2', { status: 'CHECKED_IN' }), stay('3', { status: 'CHECKED_IN' })]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.segments).toHaveLength(2);
    expect(groups[0]?.segments.map((room) => room.bookingRoomId)).toEqual(['2', '3']);
  });
});

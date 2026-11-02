import { describe, expect, it } from 'vitest';
import { calendarGroups, filterCalendar } from './calendar-view';
import type { TapeBoard } from './tape';

const stay = (id: string, label: string) => ({
  id,
  label,
  detail: `BK-${id}`,
  checkIn: '2026-10-21',
  checkOut: '2026-10-24',
  tone: 'upcoming' as const,
});
const board: TapeBoard = {
  rooms: [
    {
      id: 'r1',
      code: '101',
      roomTypeId: 'deluxe',
      typeLabel: 'Deluxe',
      segments: [stay('1', 'Đỗ Thanh Hà'), stay('2', 'Nguyễn An')],
    },
    {
      id: 'r2',
      code: '102',
      roomTypeId: 'suite',
      typeLabel: 'Suite',
      segments: [],
      outOfOrder: [{ from: '2026-10-21' }],
    },
    { id: 'r3', code: '103', roomTypeId: 'deluxe', typeLabel: 'Deluxe', segments: [] },
  ],
  unassigned: [
    { ...stay('3', 'Đỗ Thanh Hà'), roomTypeIds: ['suite', 'deluxe', 'deluxe', 'superior'] },
    { ...stay('4', 'Lê An'), roomTypeIds: ['deluxe'] },
  ],
  targetOf: new Map(),
};

describe('calendar display filters', () => {
  it('finds an accented guest without hiding the other stays of the matched room', () => {
    const result = filterCalendar(board, 'do thanh ha', '');
    expect(result.rooms.map((room) => room.code)).toEqual(['101']);
    expect(result.rooms[0]?.segments.map((segment) => segment.id)).toEqual(['1', '2']);
    expect(result.unassigned.map((segment) => segment.id)).toEqual(['3']);
    expect(result.unassigned[0]?.roomTypeIds).toEqual(['suite', 'deluxe', 'deluxe', 'superior']);
  });
  it('keeps empty and maintenance rooms, and filters unassigned stays by the same room type', () => {
    expect(filterCalendar(board, '', '').rooms).toHaveLength(3);
    const result = filterCalendar(board, '', 'suite');
    expect(result.rooms[0]?.outOfOrder).toEqual([{ from: '2026-10-21' }]);
    expect(result.unassigned.map((segment) => segment.id)).toEqual(['3']);
    expect(result.unassigned[0]?.roomTypeIds).toEqual(['suite']);
    expect(filterCalendar(board, '', 'deluxe').unassigned.map((segment) => segment.roomTypeIds)).toEqual([
      ['deluxe', 'deluxe'],
      ['deluxe'],
    ]);
    expect(board.unassigned[0]?.roomTypeIds).toHaveLength(4);
    expect(filterCalendar(board, 'bk-2', 'suite').rooms).toEqual([]);
    expect(filterCalendar(board, '103', '').rooms[0]?.segments).toEqual([]);
  });
  it('groups by stable type id, retaining source room order and grouping identical names separately', () => {
    expect(calendarGroups(board.rooms)).toEqual([
      { id: 'deluxe', name: 'Deluxe', roomIds: ['r1', 'r3'] },
      { id: 'suite', name: 'Suite', roomIds: ['r2'] },
    ]);
    expect(calendarGroups(board.rooms.map((room) => ({ ...room, typeLabel: 'Same name' })))).toHaveLength(2);
  });
});

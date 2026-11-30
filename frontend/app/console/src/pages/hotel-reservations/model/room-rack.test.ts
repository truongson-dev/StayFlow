import { expect, it } from 'vitest';
import type { Floor, Room, RoomStatus, RoomType } from '@repo/entities/property';
import type { ManagedReservation } from '@repo/entities/reservation';
import { filterRack, filterStays, roomRack } from './room-rack';

const createdAt = '2026-10-21T00:00:00Z';
const catalog = { accommodationId: 'hotel', isActive: true, createdAt, updatedAt: createdAt };
const floor: Floor = { ...catalog, id: 'floor', code: 'F1', name: 'Tầng 1', sortOrder: 1 };
const type: RoomType = {
  ...catalog,
  id: 'type',
  code: 'STD',
  name: 'Standard',
  standardAdult: 1,
  standardChildren: 0,
  maxAdult: 2,
  maxChildren: 1,
};
const ready: RoomStatus = { ...catalog, id: 'ready', code: 'READY', name: 'Sẵn sàng', description: null, sortOrder: 1 };
const occupied: RoomStatus = { ...ready, id: 'occupied', code: 'OCCUPIED', name: 'Đang có khách' };
const room = (id: string, changes: Partial<Room> = {}): Room => ({
  ...catalog,
  id,
  code: id,
  name: null,
  floorId: floor.id,
  roomTypeId: type.id,
  roomStatusId: ready.id,
  ...changes,
});
const stay = (id: string, roomId = '101', changes: Partial<ManagedReservation> = {}): ManagedReservation => ({
  id,
  bookingId: null,
  code: 'STAY0001',
  status: 'IN_HOUSE',
  roomId,
  roomCode: roomId,
  roomTypeId: type.id,
  roomTypeName: type.name,
  ratePlan: 'DAY',
  checkIn: '2026-10-20T07:00:00Z',
  checkOut: '2026-10-21T05:00:00Z',
  checkedOutAt: null,
  overdue: false,
  occupants: [
    {
      identityId: `${id}-person`,
      guestId: null,
      ageGroup: 'ADULT',
      isPrimary: true,
      fullName: 'Đỗ Thanh Hà',
      erased: false,
    },
  ],
  price: null,
  ...changes,
});
const filter = {
  query: '',
  roomTypeId: '',
  floorId: '',
  status: 'all' as const,
  today: '2026-10-21',
  timeZone: 'Asia/Ho_Chi_Minh',
};

it('keeps one hundred physical rooms without manufacturing stays for empty rooms', () => {
  const rooms = Array.from({ length: 100 }, (_, index) => room(String(101 + index)));
  const rows = [stay('direct'), stay('booked', '102', { bookingId: 'booking' })];
  const result = roomRack(rooms, rows, [ready, occupied], [type], [floor]);
  expect(result.rooms).toHaveLength(100);
  expect(result.rooms.flatMap((entry) => entry.stays)).toEqual(rows);
  expect(result.rooms.find((entry) => entry.room.id === '103')?.stays).toEqual([]);
  expect(result.unmatched).toEqual([]);
});

it('reports missing physical catalog rows instead of claiming a vacant room', () => {
  const actual = stay('actual');
  const result = roomRack([], [actual], [], [], []);
  expect(result.rooms).toEqual([]);
  expect(result.unmatched).toEqual([actual]);
  expect(filterStays([actual], filter)).toEqual([actual]);
});

it('never marks an actually occupied room ready and retains conflicting occupants for an explicit choice', () => {
  const first = stay('first');
  const second = stay('second');
  const result = roomRack([room('101')], [first, first, second], [ready], [type], [floor]);
  expect(result.rooms[0]?.stays).toEqual([first, second]);
  expect(filterRack(result.rooms, { ...filter, status: 'ready' })).toEqual([]);
  expect(filterRack(result.rooms, { ...filter, status: 'in-house' })).toHaveLength(1);
});

it('selects the whole room when a name matches and never merges separate stays with identical names', () => {
  const first = stay('first');
  const second = stay('second', '101', { bookingId: 'different-booking', code: 'STAY0002' });
  const result = roomRack([room('101'), room('102')], [first, second], [ready], [type], [floor]);
  const matches = filterRack(result.rooms, { ...filter, query: 'do thanh ha' });
  expect(matches).toHaveLength(1);
  expect(matches[0]?.stays).toEqual([first, second]);
  const hidden = stay('hidden', '102', { occupants: [{ ...first.occupants[0]!, fullName: null }] });
  expect(filterStays([hidden], { ...filter, query: 'do thanh ha' })).toEqual([]);
});

it('uses the server overdue flag and the supplied hotel date for due-out presentation', () => {
  const overdue = stay('overdue', '101', { overdue: true, checkOut: '2026-10-23T05:00:00Z' });
  const due = stay('due', '102', { checkOut: '2026-10-20T18:00:00Z' });
  const later = stay('later', '103', { checkOut: '2026-10-22T05:00:00Z' });
  expect(filterStays([overdue, due, later], { ...filter, status: 'overdue' })).toEqual([overdue]);
  expect(filterStays([overdue, due, later], { ...filter, status: 'due-out' })).toEqual([due]);
});

it('keeps an inactive occupied room visible while excluding discontinued vacant rooms', () => {
  const actual = stay('occupied');
  const result = roomRack(
    [room('101', { isActive: false }), room('102', { isActive: false })],
    [actual],
    [occupied],
    [type],
    [floor],
  );
  expect(result.rooms.map((entry) => entry.room.id)).toEqual(['101']);
  expect(filterRack(result.rooms, { ...filter, status: 'ready' })).toEqual([]);
});

import { describe, it, expect } from 'vitest';
import type { ReceptionCheckinGroup } from '@repo/entities/guest';
import type { BookingDetail, RoomAvailability } from '@repo/entities/booking';
import {
  walkInDraft,
  arrivalRooms,
  arrivalFolders,
  arrivalProgress,
  assignedStays,
  declaredBooker,
  declaredSelection,
  heldRoomReady,
  readyRooms,
} from './group-arrival';

const group = (): ReceptionCheckinGroup => ({
  group: {
    id: 'group',
    code: 'ABC123',
    checkInDate: '2026-09-29',
    checkOutDate: '2026-10-01',
    purpose: 'leisure',
    roomPreference: 'family',
    otaSource: 'not_online',
    status: 'SUBMITTED',
    expiresAt: '2099-10-01T00:00:00Z',
    people: ['representative', 'companion', 'child'].map((id, index) => ({
      id,
      guestId: null,
      checkinGroupId: 'group',
      bookingId: null,
      reservationId: null,
      role: index === 0 ? 'REPRESENTATIVE' : 'MEMBER',
      ageGroup: index === 2 ? 'CHILD' : 'ADULT',
      gender: null,
      birthYear: index === 2 ? 2020 : 1990,
      nationality: 'VN',
      purged: false,
      anonymised: false,
      purgeAfter: null,
      person: {
        fullName: id,
        dateOfBirth: index === 2 ? '2020-01-01' : '1990-01-01',
        documentType: 'cccd',
        documentNumber: '001190123456',
        phone: null,
        email: null,
        address: '12 Tran Phu',
        relation: null,
      },
    })),
  },
});
describe('declaration-driven reception', () => {
  it('keeps incomplete groups actionable and groups the completed people by actual reservation', () => {
    const value = group();
    value.group.people[0]!.reservationId = 'stay-101';
    value.group.people[0]!.bookingId = 'booking';
    value.group.people[2]!.reservationId = 'stay-101';
    value.group.people[2]!.bookingId = 'booking';
    expect(
      arrivalFolders(value)
        .find((folder) => folder.key === 'waiting')!
        .people.map((person) => person.id),
    ).toEqual(['companion']);
    expect(assignedStays(value)).toHaveLength(1);
    expect(assignedStays(value)[0]?.reservationId).toBe('stay-101');
    expect(assignedStays(value)[0]?.people).toHaveLength(2);
    const selected = declaredSelection(value, ['representative', 'companion'], '2026-09-29', null);
    expect(selected.people.map((person) => person.id)).toEqual(['companion']);
    expect(selected.ready).toBe(true);
  });
  it('only completes a group when the backend marks every declared person as used', () => {
    const value = group();
    for (const person of value.group.people) {
      person.bookingId = 'booking';
      person.reservationId = `stay-${person.id}`;
    }
    expect(arrivalProgress(value)).toMatchObject({
      waiting: 0,
      assigned: 3,
      unavailable: 0,
      total: 3,
      complete: false,
    });
    value.group.status = 'USED';
    expect(arrivalProgress(value).complete).toBe(true);
    value.group.people[2]!.reservationId = null;
    value.group.people[2]!.bookingId = null;
    expect(arrivalProgress(value)).toMatchObject({ assigned: 2, total: 3, complete: false });
  });
  it('rejects expired and purged declarations but accepts a child as primary', () => {
    const value = group();
    expect(declaredSelection(value, ['child', 'representative'], '2026-09-29', null).ready).toBe(true);
    expect(
      declaredSelection(value, ['representative', 'child'], '2026-09-29', { maxAdult: 1, maxChildren: 0 }).overCapacity,
    ).toBe(true);
    value.group.people[0]!.person = null;
    expect(declaredBooker(value)).toBeNull();
    value.group.status = 'EXPIRED';
    expect(declaredSelection(value, ['companion'], '2026-09-29', null).ready).toBe(false);
  });
  it('prefills the booker without inferring a booking and reuses an existing guest profile', () => {
    const value = group();
    expect(declaredBooker(value)).toEqual({ booker: { fullName: 'representative' } });
    value.group.people[0]!.guestId = 'guest';
    expect(declaredBooker(value)).toEqual({ bookerGuestId: 'guest' });
  });
  it('only offers pending rooms of confirmed or partially checked-in bookings', () => {
    const booking = {
      status: 'CHECKED_IN',
      rooms: [
        { id: 'a', status: 'IN_HOUSE' },
        { id: 'b', status: 'PENDING' },
      ],
    } as BookingDetail;
    expect(arrivalRooms(booking).map((room) => room.id)).toEqual(['b']);
    for (const status of ['HOLD', 'CANCELLED', 'CHECKED_OUT', 'NO_SHOW'] as const)
      expect(arrivalRooms({ ...booking, status })).toEqual([]);
  });
});

it('selecting fifty rooms submits only occupied allocations and preserves conflicts for correction', () => {
  const selected = Array.from({ length: 50 }, (_, i) => `room-${i}`);
  const available = selected.map((roomId) => ({ roomId, roomTypeId: 'type', available: true, statusCode: 'READY' }));
  const types = [{ id: 'type', maxAdult: 2, maxChildren: 1 }];
  const assignments = { 'room-0': ['representative'], 'room-1': ['companion'] };
  const draft = walkInDraft(group(), selected, assignments, available, types, '2026-09-29');
  expect(draft).toMatchObject({ ready: true, ignoredRooms: 48, peopleCount: 2 });
  expect(draft.rooms.map((room) => room.roomId)).toEqual(['room-0', 'room-1']);
  expect(walkInDraft(group(), selected, {}, available, types, '2026-09-29').ready).toBe(false);
  available[0]!.available = false;
  const conflict = walkInDraft(group(), selected, assignments, available, types, '2026-09-29');
  expect(conflict.ready).toBe(false);
  expect(conflict.rooms).toHaveLength(2);
  expect(conflict.peopleCount).toBe(2);
  const changed = group();
  changed.group.people[1]!.reservationId = 'other-stay';
  expect(walkInDraft(changed, selected, assignments, available, types, '2026-09-29').ready).toBe(false);
});

describe('the room a guest can take', () => {
  const room = (roomId: string, over: Partial<RoomAvailability> = {}): RoomAvailability => ({
    roomId,
    roomCode: roomId,
    roomTypeId: 't',
    statusCode: 'READY',
    available: true,
    reasons: [],
    businessStates: [],
    ...over,
  });
  const dirty = room('dirty', { statusCode: 'DIRTY' });
  const held = room('held', { available: false, reasons: ['BOOKED'] });
  const blocked = room('blocked', { available: false, reasons: ['BOOKED', 'MAINTENANCE'] });

  it('offers only free, clean rooms', () => {
    expect(readyRooms([room('a'), dirty, held]).map(({ roomId }) => roomId)).toEqual(['a']);
  });

  it('takes the booking’s own hold for a ready room, and nothing else that blocks it', () => {
    expect(heldRoomReady([held], 'held')).toBe(true);
    expect(heldRoomReady([room('a')], 'a')).toBe(true);
    expect(heldRoomReady([{ ...held, statusCode: 'DIRTY' }], 'held')).toBe(false);
    expect(heldRoomReady([blocked], 'blocked')).toBe(false);
    expect(heldRoomReady([room('a')], 'absent')).toBe(false);
  });
});

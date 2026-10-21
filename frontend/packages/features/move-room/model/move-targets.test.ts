import { describe, expect, it } from 'vitest';
import type { RoomAvailability } from '@repo/entities/booking';
import { moveRerateApplies, moveTargets } from './move-targets';

const room = (roomId: string, roomTypeId: string, overrides: Partial<RoomAvailability> = {}): RoomAvailability => ({
  roomId,
  roomCode: roomId,
  roomTypeId,
  statusCode: 'READY',
  available: true,
  reasons: [],
  businessStates: [],
  ...overrides,
});

describe('move targets', () => {
  const moving = { roomId: '102', roomTypeId: 'standard' };

  it('offers free clean rooms other than its own, its own room type first', () => {
    const groups = moveTargets(
      [
        room('201', 'deluxe'),
        room('101', 'standard'),
        room('102', 'standard'),
        room('103', 'standard', { statusCode: 'DIRTY' }),
        room('104', 'standard', { available: false, reasons: ['BOOKED'] }),
        room('301', 'suite'),
        room('105', 'standard'),
        room('202', 'deluxe'),
      ],
      moving,
    );
    expect(groups.map((group) => [group.roomTypeId, group.current, group.rooms.map((item) => item.roomId)])).toEqual([
      ['standard', true, ['101', '105']],
      ['deluxe', false, ['201', '202']],
      ['suite', false, ['301']],
    ]);
  });

  it('excludes a free destination that cannot accommodate the current adults or children', () => {
    const rooms = [room('201', 'single'), room('202', 'adults-only'), room('203', 'family')];
    const types = [
      { id: 'single', maxAdult: 1, maxChildren: 1 },
      { id: 'adults-only', maxAdult: 2, maxChildren: 0 },
      { id: 'family', maxAdult: 2, maxChildren: 1 },
    ];
    const occupied = {
      ...moving,
      occupants: [{ ageGroup: 'ADULT' }, { ageGroup: 'ADULT' }, { ageGroup: 'CHILD' }],
    } as const;
    expect(moveTargets(rooms, occupied, types).map((group) => group.roomTypeId)).toEqual(['family']);
    // Without catalog read permission the server remains the capacity authority.
    expect(moveTargets(rooms, occupied).length).toBe(3);
  });

  it('leaves out room types with no room to move into', () => {
    expect(moveTargets([room('102', 'standard'), room('201', 'deluxe', { statusCode: 'DIRTY' })], moving)).toEqual([]);
  });

  it('asks about re-rating only for another room type', () => {
    expect(moveRerateApplies(room('201', 'deluxe'), moving)).toBe(true);
    expect(moveRerateApplies(room('101', 'standard'), moving)).toBe(false);
    expect(moveRerateApplies(undefined, moving)).toBe(false);
  });
});

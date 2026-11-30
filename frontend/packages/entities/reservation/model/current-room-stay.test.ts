import { describe, expect, it } from 'vitest';
import { isCurrentRoomStay, type Reservation } from '../index';

const now = Date.parse('2026-09-15T12:00:00Z');
const stay: Reservation = {
  id: 'stay-1',
  code: 'ABCD1234',
  roomId: 'room-1',
  startsAt: '2026-09-15T10:00:00Z',
  expiresAt: '2026-09-16T10:00:00Z',
};

describe('current room stay eligibility', () => {
  it('accepts the current stay including the arrival instant and legacy null start', () => {
    expect(isCurrentRoomStay(stay, 'room-1', now)).toBe(true);
    expect(isCurrentRoomStay(stay, 'room-1', Date.parse(stay.startsAt!))).toBe(true);
    expect(isCurrentRoomStay({ ...stay, startsAt: null }, 'room-1', now)).toBe(true);
  });
  it('rejects missing PMS linkage, another room, scheduled arrivals and ended history', () => {
    expect(isCurrentRoomStay(undefined, 'room-1', now)).toBe(false);
    expect(isCurrentRoomStay(stay, 'room-2', now)).toBe(false);
    expect(isCurrentRoomStay({ ...stay, startsAt: '2026-09-15T13:00:00Z' }, 'room-1', now)).toBe(false);
    expect(isCurrentRoomStay(stay, 'room-1', Date.parse(stay.expiresAt))).toBe(false);
    expect(isCurrentRoomStay(stay, 'room-1', Date.parse(stay.expiresAt) + 1)).toBe(false);
  });
});

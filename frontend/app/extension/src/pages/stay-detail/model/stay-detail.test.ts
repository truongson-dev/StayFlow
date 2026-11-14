import { expect, it } from 'vitest';
import type { ManagedReservation } from '@repo/entities/reservation';
import { stayDetail } from './stay-detail';

it('maps a booking stay with its admitted guests', () => {
  const stay = {
    id: 'stay',
    code: 'NATIVE01',
    status: 'IN_HOUSE',
    roomCode: '101',
    roomTypeName: 'Deluxe',
    checkIn: '2026-10-21T07:00:00Z',
    checkOut: '2026-10-23T05:00:00Z',
    overdue: true,
    occupants: [{ identityId: 'p', guestId: 'g', fullName: 'An', erased: false, isPrimary: true, ageGroup: 'ADULT' }],
  } as ManagedReservation;
  expect(stayDetail(stay)).toMatchObject({
    status: 'in-house',
    roomCode: '101',
    overdue: true,
    guests: [{ id: 'p', fullName: 'An', erased: false, isPrimary: true, ageGroup: 'ADULT' }],
  });
  expect(stayDetail({ ...stay, status: 'CHECKED_OUT' }).status).toBe('checked-out');
});

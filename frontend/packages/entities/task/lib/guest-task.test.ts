import { describe, expect, it } from 'vitest';
import {
  isGuestRequest,
  isGuestTaskCancellable,
  isTaskCancelled,
  isTaskTerminal,
  guestRequestPhase,
  type Task,
} from '../index';
describe('guest task lifecycle contract', () => {
  it.each(['broadcasted', 'escalated_to_reception'] as const)(
    'allows unowned %s requests in the same reservation',
    (status) => {
      const task = {
        status,
        ownerStaffId: null,
        reservationId: 'reservation',
        createdByStaffId: null,
        origin: 'manual',
      };
      expect(isGuestTaskCancellable(task, 'reservation')).toBe(true);
      expect(isGuestTaskCancellable(task, 'another-reservation')).toBe(false);
    },
  );
  it.each(['claimed', 'force_assigned', 'completed', 'cancelled_by_guest', 'cancelled_by_reception'] as const)(
    'disallows %s cancellation although a guest never reads who holds it',
    (status) => {
      const task = {
        status,
        ownerStaffId: null,
        reservationId: 'reservation',
        createdByStaffId: null,
        origin: 'manual',
      };
      expect(isGuestTaskCancellable(task, 'reservation')).toBe(false);
    },
  );
  it.each([
    'broadcasted',
    'claimed',
    'escalated_to_reception',
    'force_assigned',
    'completed',
    'cancelled_by_guest',
    'cancelled_by_reception',
  ] satisfies Task['status'][])('classifies %s history by backend terminal states', (status) => {
    expect(isTaskTerminal({ status })).toBe(
      ['completed', 'cancelled_by_guest', 'cancelled_by_reception'].includes(status),
    );
    expect(isTaskCancelled({ status })).toBe(['cancelled_by_guest', 'cancelled_by_reception'].includes(status));
  });
  it.each([
    { createdByStaffId: 'staff', origin: 'manual' },
    { createdByStaffId: null, origin: 'system' },
  ])('disallows requests not created by this guest %j', (source) => {
    expect(
      isGuestTaskCancellable({ status: 'broadcasted', reservationId: 'reservation', ...source }, 'reservation'),
    ).toBe(false);
  });
});
describe('guest request conversation contract', () => {
  it('gives a conversation only to a request the guest raised', () => {
    expect(isGuestRequest({ reservationId: 'reservation', createdByStaffId: null, origin: 'manual' })).toBe(true);
  });
  it.each([
    ['internal work', { reservationId: null, createdByStaffId: 'reception', origin: 'manual' }],
    ['internal work for a stay', { reservationId: 'reservation', createdByStaffId: 'reception', origin: 'manual' }],
    [
      'the checkout inspection',
      { reservationId: 'reservation', createdByStaffId: null, origin: 'checkout_inspection' },
    ],
  ])('has no conversation for %s', (_, task) => {
    expect(isGuestRequest(task)).toBe(false);
  });
});

describe('guest request public phase', () => {
  it.each([
    ['broadcasted', 'waiting'],
    ['escalated_to_reception', 'waiting'],
    ['claimed', 'assigned'],
    ['force_assigned', 'assigned'],
    ['completed', 'completed'],
    ['cancelled_by_guest', 'cancelled'],
    ['cancelled_by_reception', 'cancelled'],
  ] as const)('classifies %s independently of the redacted owner ID', (status, expected) => {
    const guestTask = { status, ownerStaffId: null };
    expect(guestRequestPhase(guestTask)).toBe(expected);
  });
  it('returns to waiting when a holder releases an active request', () => {
    expect(guestRequestPhase({ status: 'claimed' })).toBe('assigned');
    expect(guestRequestPhase({ status: 'escalated_to_reception' })).toBe('waiting');
  });
});

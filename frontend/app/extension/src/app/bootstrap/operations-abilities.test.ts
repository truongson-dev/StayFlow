import { describe, expect, it } from 'vitest';
import type { MyAccess } from '@repo/entities/access';
import { operationsAbilities } from './operations-abilities';

const access = (permissionCodes: string[], roleCodes: string[] = []): MyAccess => ({
  type: 'STAFF',
  id: 'staff',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes,
  permissionCodes,
  requiresWorkShiftCodes: [],
  delegatablePermissionCodes: [],
});

describe('extension operations abilities', () => {
  it('opens the tabs the access can read, in rail order', () => {
    expect(operationsAbilities(access([]), undefined).tabs).toEqual([]);
    expect(
      operationsAbilities(access(['booking.stay.check_in', 'task.task.read', 'staff.account.read']), undefined).tabs,
    ).toEqual(['reservation', 'dispatch', 'staff']);
    // Native checkout requests alone still open the work list.
    expect(
      operationsAbilities(access(['reservation.reservation.read', 'booking.stay.check_out']), undefined).tabs,
    ).toEqual(['reservation', 'dispatch']);
  });

  it('searches bookings only in a hotel known to run StayFlow as its PMS', () => {
    const desk = access(['booking.booking.read', 'booking.stay.check_in']);
    expect(operationsAbilities(desk, true).canSearchBookings).toBe(true);
    expect(operationsAbilities(desk, false).canSearchBookings).toBe(false);
    expect(operationsAbilities(desk, undefined).canSearchBookings).toBe(false);
    expect(operationsAbilities(desk, true).canCheckIn).toBe(true);
  });

  it('creates internal tasks only as a receptionist with the create grant', () => {
    expect(operationsAbilities(access(['task.task.create']), undefined).canCreateTask).toBe(false);
    expect(operationsAbilities(access(['task.task.create'], ['receptionist']), undefined).canCreateTask).toBe(true);
  });

  it('manages the cash shift only with its read and an open or close grant', () => {
    expect(operationsAbilities(access(['finance.cash_shift.open']), undefined).canManageShift).toBe(false);
    const cashier = operationsAbilities(access(['finance.cash_shift.read', 'finance.cash_shift.close']), undefined);
    expect(cashier).toMatchObject({ canManageShift: true, canOpenShift: false, canCloseShift: true });
  });
});

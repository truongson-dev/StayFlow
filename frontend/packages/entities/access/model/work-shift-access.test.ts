import { expect, it } from 'vitest';
import { accessDuringWorkShift, requiresStaffWorkShift } from './work-shift-access';
import type { MyAccess } from './access.schema';

const access: MyAccess = {
  type: 'STAFF',
  id: 'staff',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes: ['receptionist'],
  permissionCodes: ['booking.booking.read', 'booking.stay.check_out', 'communication.channel.read'],
  requiresWorkShiftCodes: ['booking.stay.check_out'],
  delegatablePermissionCodes: [],
};
it('keeps reads outside duty without mutating the grant snapshot', () => {
  expect(accessDuringWorkShift(access, false)?.permissionCodes).toEqual([
    'booking.booking.read',
    'communication.channel.read',
  ]);
  expect(access.permissionCodes).toContain('booking.stay.check_out');
  expect(accessDuringWorkShift(access, true)).toBe(access);
});
it('leaves owner, exempt and older-server snapshots unchanged', () => {
  const owner = { ...access, type: 'OWNER' };
  expect(accessDuringWorkShift(owner, false)).toBe(owner);
  const exempt = { ...access, requiresWorkShiftCodes: [] };
  expect(accessDuringWorkShift(exempt, false)).toBe(exempt);
  const legacy = { ...access, requiresWorkShiftCodes: undefined };
  expect(accessDuringWorkShift(legacy, false)).toBe(legacy);
  expect(accessDuringWorkShift(undefined, false)).toBeUndefined();
});

it('requires duty for housekeeping even with read-only grants or absent shift metadata', () => {
  for (const requiresWorkShiftCodes of [undefined, [], ['task.task.claim']]) {
    expect(
      requiresStaffWorkShift({
        ...access,
        roleCodes: ['housekeeper'],
        permissionCodes: ['communication.channel.read'],
        requiresWorkShiftCodes,
      }),
    ).toBe(true);
  }
  expect(requiresStaffWorkShift({ ...access, roleCodes: [] })).toBe(true);
  expect(requiresStaffWorkShift({ ...access, roleCodes: ['manager'] })).toBe(false);
  expect(requiresStaffWorkShift({ ...access, type: 'OWNER' })).toBe(false);
});

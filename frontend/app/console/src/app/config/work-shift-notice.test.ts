import type { MyAccess } from '@repo/entities/access';
import { describe, expect, it } from 'vitest';
import { mustStartShift } from './work-shift-notice';

const staff: MyAccess = {
  type: 'STAFF',
  id: 'staff',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes: ['receptionist'],
  permissionCodes: ['inventory.item.read'],
  delegatablePermissionCodes: [],
};

describe('telling an account to start a shift', () => {
  it('tells staff admitted by shift who are off duty', () => {
    expect(mustStartShift(staff, false)).toBe(true);
    expect(mustStartShift({ ...staff, roleCodes: [] }, false)).toBe(true);
  });

  it('never tells a manager, who works without a shift, even when off duty', () => {
    expect(mustStartShift({ ...staff, roleCodes: ['manager'] }, false)).toBe(false);
    expect(mustStartShift({ ...staff, roleCodes: ['receptionist', 'manager'] }, false)).toBe(false);
  });

  it('never tells an Owner', () => {
    expect(mustStartShift({ ...staff, type: 'OWNER', roleCodes: [] }, false)).toBe(false);
  });

  it('does not tell staff who are on duty', () => {
    expect(mustStartShift(staff, true)).toBe(false);
  });

  it('does not tell anyone before the access is known', () => {
    expect(mustStartShift(undefined, false)).toBe(false);
  });
});

it('does not show a banner while duty is pending or failed', () => {
  expect(mustStartShift(staff, undefined)).toBe(false);
});

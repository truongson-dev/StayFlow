import { expect, it } from 'vitest';
import { isTenantAdministrator } from './tenant-administrator';

it('names the hotel Owner and its managers as tenant administrators', () => {
  expect(isTenantAdministrator({ type: 'OWNER', roleCodes: [] })).toBe(true);
  expect(isTenantAdministrator({ type: 'STAFF', roleCodes: ['receptionist', 'manager'] })).toBe(true);
});

it('never names other staff, guests or a missing session', () => {
  expect(isTenantAdministrator({ type: 'STAFF', roleCodes: ['receptionist'] })).toBe(false);
  expect(isTenantAdministrator({ type: 'STAFF', roleCodes: [] })).toBe(false);
  // The manager role belongs to staff: a guest or agency identity carrying the code is still not an administrator.
  expect(isTenantAdministrator({ type: 'GUEST', roleCodes: ['manager'] })).toBe(false);
  expect(isTenantAdministrator(null)).toBe(false);
  expect(isTenantAdministrator(undefined)).toBe(false);
});

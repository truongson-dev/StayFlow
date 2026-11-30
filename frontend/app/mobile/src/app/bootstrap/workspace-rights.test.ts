import { describe, expect, it } from 'vitest';
import type { MyAccess } from '@repo/entities/access';
import { EXTERNAL_PMS_PROFILE_ID, NATIVE_PMS_PROFILE_ID, type PmsProfileId } from '@repo/entities/property';
import { isScreenAllowed, workspaceRights } from './workspace-rights';

const native: { pmsProfileId: PmsProfileId } = { pmsProfileId: NATIVE_PMS_PROFILE_ID };
const external: { pmsProfileId: PmsProfileId } = { pmsProfileId: EXTERNAL_PMS_PROFILE_ID };

function access(permissionCodes: string[], overrides: Partial<MyAccess> = {}): MyAccess {
  return {
    type: 'STAFF',
    id: 'staff',
    accommodationId: 'hotel',
    revision: 1,
    roleCodes: ['receptionist'],
    permissionCodes,
    delegatablePermissionCodes: [],
    ...overrides,
  };
}

const registration = ['reservation.reservation.update', 'reservation.qr.generate', 'property.room.read'];
const context = { access: undefined, identityId: 'staff', hasInbox: true, hasToday: true };

describe('workspace rights', () => {
  it('offers manual stay registration only in an external-PMS hotel', () => {
    expect(workspaceRights(access(registration), external, 'STAFF').canRegister).toBe(true);
    expect(workspaceRights(access(registration), native, 'STAFF').canRegister).toBe(false);
  });
  it('withholds the cash and debt screens until a native hotel has loaded', () => {
    const money = access(['finance.cash_entry.read', 'finance.debt.read']);
    expect(workspaceRights(money, native, 'STAFF')).toMatchObject({ canReadCash: true, canReadDebts: true });
    expect(workspaceRights(money, external, 'STAFF')).toMatchObject({ canReadCash: false, canReadDebts: false });
    expect(workspaceRights(money, undefined, 'STAFF')).toMatchObject({ canReadCash: false, canReadDebts: false });
  });
  it('lets staff and owners talk on the radio, never another actor', () => {
    const voice = access(['communication.voice.use']);
    expect(workspaceRights(voice, native, 'STAFF').canVoice).toBe(true);
    expect(workspaceRights(voice, native, 'OWNER').canVoice).toBe(true);
    expect(workspaceRights(voice, native, 'GUEST').canVoice).toBe(false);
    expect(workspaceRights(access([]), native, 'STAFF').canVoice).toBe(false);
  });
  it('shows the management tab to an owner or manager who reads staff', () => {
    const staff = ['staff.account.read'];
    expect(workspaceRights(access(staff, { type: 'OWNER', roleCodes: [] }), native, 'OWNER').managementNavigation).toBe(
      true,
    );
    expect(workspaceRights(access(staff, { roleCodes: ['manager'] }), native, 'STAFF').managementNavigation).toBe(true);
    expect(workspaceRights(access(staff), native, 'STAFF').managementNavigation).toBe(false);
    expect(workspaceRights(access([], { roleCodes: ['manager'] }), native, 'STAFF').managementNavigation).toBe(false);
  });
  it('uses compact navigation for accountants and storekeepers unless manager takes precedence', () => {
    expect(workspaceRights(access([], { roleCodes: ['accountant'] }), native, 'STAFF').compactStaffNavigation).toBe(
      true,
    );
    expect(workspaceRights(access([], { roleCodes: ['storekeeper'] }), native, 'STAFF').compactStaffNavigation).toBe(
      true,
    );
    expect(
      workspaceRights(access([], { roleCodes: ['storekeeper', 'manager'] }), native, 'STAFF').compactStaffNavigation,
    ).toBe(false);
    expect(
      workspaceRights(access([], { type: 'OWNER', roleCodes: ['storekeeper'] }), native, 'OWNER')
        .compactStaffNavigation,
    ).toBe(false);
  });
});

describe('screen still allowed', () => {
  it('closes a task once the task read right is revoked', () => {
    const screen = { name: 'task', id: 'task-1' } as const;
    expect(isScreenAllowed(screen, workspaceRights(access(['task.task.read']), native, 'STAFF'), context)).toBe(true);
    expect(isScreenAllowed(screen, workspaceRights(access([]), native, 'STAFF'), context)).toBe(false);
  });
  it('keeps the cash summary only while the business day is known', () => {
    const rights = workspaceRights(access(['finance.cash_entry.read']), native, 'STAFF');
    expect(isScreenAllowed({ name: 'cash-summary' }, rights, context)).toBe(true);
    expect(isScreenAllowed({ name: 'cash-summary' }, rights, { ...context, hasToday: false })).toBe(false);
  });
  it('keeps the inbox only while there is a recipient', () => {
    const rights = workspaceRights(access([]), native, 'STAFF');
    expect(isScreenAllowed({ name: 'notifications' }, rights, context)).toBe(true);
    expect(isScreenAllowed({ name: 'notifications' }, rights, { ...context, hasInbox: false })).toBe(false);
  });
  it('always allows screens without a right of their own', () => {
    expect(isScreenAllowed({ name: 'home' }, workspaceRights(undefined, undefined, undefined), context)).toBe(true);
  });
});

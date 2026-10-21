import { expect, it } from 'vitest';
import type { MyAccess, Permission, RoleTemplate, StaffAccess } from './access.schema';
import { creatableStaffRoles, staffAccessRights, staffAccessSelection } from './staff-access-policy';

const actor: MyAccess = {
  type: 'STAFF',
  id: 'actor',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes: [],
  permissionCodes: [
    'authorization.permission.read',
    'authorization.staff_access.update',
    'authorization.delegation.update',
  ],
  delegatablePermissionCodes: ['task.read'],
};
const owner: MyAccess = { ...actor, type: 'OWNER' };
const current: StaffAccess = {
  staffId: 'target',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes: [],
  permissionCodes: ['task.read', 'task.update'],
  delegatablePermissionCodes: [],
};
const roles: RoleTemplate[] = [
  { code: 'reader', name: 'Reader', description: null, active: true, permissionCodes: ['task.read'] },
  { code: 'editor', name: 'Editor', description: null, active: true, permissionCodes: ['task.read', 'task.update'] },
  { code: 'inactive', name: 'Inactive', description: null, active: false, permissionCodes: [] },
];
const catalog: Permission[] = ['task.read', 'task.update', 'task.create'].map((code) => ({
  code,
  domainCode: 'task',
  name: code,
  description: null,
  active: true,
  staffAssignable: true,
}));

it('blocks self-edit, inactive targets and missing catalog access; only owners delegate', () => {
  expect(staffAccessRights(actor, { id: actor.id, active: true })).toEqual({ canEdit: false, canDelegate: false });
  expect(staffAccessRights(actor, { id: 'target', active: true })).toEqual({ canEdit: true, canDelegate: false });
  expect(staffAccessRights(owner, { id: 'target', active: true })).toEqual({ canEdit: true, canDelegate: true });
  expect(staffAccessRights(owner, { id: 'target', active: false })).toEqual({ canEdit: false, canDelegate: false });
  expect(staffAccessRights({ ...owner, permissionCodes: [] }, { id: 'target', active: true })).toEqual({
    canEdit: false,
    canDelegate: false,
  });
});
it('limits initial staff roles to active roles inside the delegation scope', () => {
  expect(creatableStaffRoles(actor, roles).map((role) => role.code)).toEqual(['reader']);
  expect(creatableStaffRoles(owner, roles).map((role) => role.code)).toEqual(['reader', 'editor']);
});
it('allows revoking inactive assigned permissions, but cannot grant them or exceed scope', () => {
  const inactiveCatalog = catalog.map((permission) => ({ ...permission, active: false }));
  expect(
    staffAccessSelection(actor, current, inactiveCatalog, roles, 'revoke', []).options.map((item) => item.code),
  ).toEqual(['task.read']);
  expect(staffAccessSelection(owner, current, inactiveCatalog, roles, 'grant', []).options).toEqual([]);
  expect(staffAccessSelection(owner, current, catalog, roles, 'grant', []).options.map((item) => item.code)).toEqual([
    'task.create',
  ]);
});
it('checks removals as well as additions when replacing roles', () => {
  expect(staffAccessSelection(actor, current, catalog, roles, 'roles', ['reader']).valid).toBe(false);
  expect(staffAccessSelection(actor, current, catalog, roles, 'roles', ['editor']).valid).toBe(true);
  expect(staffAccessSelection(owner, current, catalog, roles, 'roles', []).valid).toBe(true);
});
it('permits clearing delegations but requires a grant/revoke selection and caps changes at 100', () => {
  for (const mode of ['grant', 'revoke'] as const)
    expect(staffAccessSelection(owner, current, catalog, roles, mode, []).valid).toBe(false);
  expect(staffAccessSelection(owner, current, catalog, roles, 'delegations', []).valid).toBe(true);
  expect(
    staffAccessSelection(
      owner,
      current,
      catalog,
      roles,
      'delegations',
      Array.from({ length: 101 }, (_, i) => String(i)),
    ).valid,
  ).toBe(false);
});

it('gives managers Owner editing authority with actual Staff identity, and cannot promote ordinary delegates implicitly', () => {
  const manager = { ...actor, roleCodes: ['manager'] };
  expect(staffAccessRights(manager, { id: manager.id, active: true })).toEqual({ canEdit: true, canDelegate: true });
  expect(staffAccessRights(manager, { id: 'target', active: false })).toEqual({ canEdit: false, canDelegate: false });
  expect(creatableStaffRoles(manager, roles)).toEqual(creatableStaffRoles(owner, roles));
  const managerRole = {
    code: 'manager',
    name: 'Manager',
    description: null,
    active: true,
    permissionCodes: ['task.read'],
  };
  expect(creatableStaffRoles(actor, [managerRole])).toEqual([]);
  expect(staffAccessSelection(actor, current, catalog, [managerRole], 'roles', ['manager']).valid).toBe(false);
  expect(staffAccessSelection(manager, current, catalog, [managerRole], 'roles', ['manager']).valid).toBe(true);
  expect(staffAccessRights({ ...manager, roleCodes: [] }, { id: manager.id, active: true }).canEdit).toBe(false);
});

it('locks the roles of a manager for anyone but a tenant administrator, whatever roles are chosen', () => {
  const managed = { ...current, roleCodes: ['manager'] };
  const manager = { ...actor, roleCodes: ['manager'] };
  for (const choice of [[], ['editor'], ['reader']]) {
    const selection = staffAccessSelection(actor, managed, catalog, roles, 'roles', choice);
    expect(selection).toMatchObject({ rolesLocked: true, valid: false });
  }
  expect(staffAccessSelection(actor, managed, catalog, roles, 'grant', ['task.read']).rolesLocked).toBe(false);
  expect(staffAccessSelection(manager, managed, catalog, roles, 'roles', ['editor'])).toMatchObject({
    rolesLocked: false,
    valid: true,
  });
});

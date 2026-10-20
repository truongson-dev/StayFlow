import type { MyAccess, Permission, RoleTemplate, StaffAccess } from './access.schema';
import { hasPermission } from './has-permission';
import { isTenantAdministrator } from './tenant-administrator';

export type StaffAccessMode = 'grant' | 'revoke' | 'roles' | 'delegations';

/** The most permissions or roles one access change may carry. */
export const staffAccessSelectionLimit = 100;

export function isPermissionDelegatable(actor: MyAccess, code: string) {
  return isTenantAdministrator(actor) || actor.delegatablePermissionCodes.includes(code);
}

export function staffAccessRights(actor: MyAccess, staff: { id: string; active: boolean }) {
  const catalog = hasPermission(actor, 'authorization.permission.read');
  return {
    canEdit:
      staff.active &&
      catalog &&
      hasPermission(actor, 'authorization.staff_access.update') &&
      (isTenantAdministrator(actor) || actor.id !== staff.id),
    canDelegate:
      staff.active &&
      catalog &&
      isTenantAdministrator(actor) &&
      hasPermission(actor, 'authorization.delegation.update'),
  };
}

export function creatableStaffRoles(actor: MyAccess, roles: RoleTemplate[]) {
  return roles.filter(
    (role) =>
      role.active &&
      (role.code !== 'manager' || isTenantAdministrator(actor)) &&
      role.permissionCodes.every((code) => isPermissionDelegatable(actor, code)),
  );
}

export function staffAccessSelection(
  actor: MyAccess,
  current: StaffAccess | undefined,
  catalog: Permission[],
  roles: RoleTemplate[],
  mode: StaffAccessMode | null,
  selected: string[],
) {
  const availablePermissions = catalog.filter((item) =>
    mode === 'revoke'
      ? current?.permissionCodes.includes(item.code) && isPermissionDelegatable(actor, item.code)
      : item.active &&
        item.staffAssignable &&
        (mode === 'delegations' || isPermissionDelegatable(actor, item.code)) &&
        (mode !== 'grant' || !current?.permissionCodes.includes(item.code)),
  );
  const options =
    mode === 'roles'
      ? roles.filter((role) => role.active && (role.code !== 'manager' || isTenantAdministrator(actor)))
      : availablePermissions;
  const rolePermissions = [
    ...new Set(roles.filter((role) => selected.includes(role.code)).flatMap((role) => role.permissionCodes)),
  ];
  const roleDelta = current
    ? [
        ...current.permissionCodes.filter((code) => !rolePermissions.includes(code)),
        ...rolePermissions.filter((code) => !current.permissionCodes.includes(code)),
      ]
    : [];
  // Only a tenant administrator changes the roles of a manager: no role choice can lift it.
  const rolesLocked = mode === 'roles' && !isTenantAdministrator(actor) && !!current?.roleCodes.includes('manager');
  const valid =
    mode !== null &&
    !rolesLocked &&
    selected.length <= staffAccessSelectionLimit &&
    (mode === 'roles'
      ? (isTenantAdministrator(actor) || !selected.includes('manager')) &&
        roleDelta.every((code) => isPermissionDelegatable(actor, code))
      : mode === 'delegations' || selected.length > 0);
  return { options, rolePermissions, rolesLocked, valid };
}

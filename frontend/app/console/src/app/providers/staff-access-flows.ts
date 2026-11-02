import { createApplyStaffRoles } from '@repo/features/apply-staff-roles';
import { createGrantPermissions } from '@repo/features/grant-permissions';
import { createRevokePermissions, type RevokePermissionsDependencies } from '@repo/features/revoke-permissions';
import { createSetStaffDelegations } from '@repo/features/set-staff-delegations';

/** A disposed editor cannot send with the next hotel's or session's credentials. */
export function createStaffAccessFlows(dependencies: RevokePermissionsDependencies) {
  let disposed = false;
  const deps = { ...dependencies, getContext: () => (disposed ? null : dependencies.getContext()) };
  const roles = createApplyStaffRoles(deps);
  const grant = createGrantPermissions(deps);
  const revoke = createRevokePermissions(deps);
  const delegations = createSetStaffDelegations(deps);
  return {
    flows: { roles, grant, revoke, delegations },
    dispose() {
      disposed = true;
      roles.reset();
      grant.reset();
      revoke.reset();
      delegations.reset();
    },
  };
}

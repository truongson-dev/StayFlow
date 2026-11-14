import type { createGrantPermissions } from '@repo/features/grant-permissions';
import type { createRevokePermissions } from '@repo/features/revoke-permissions';
import type { createApplyStaffRoles } from '@repo/features/apply-staff-roles';
import type { createSetStaffDelegations } from '@repo/features/set-staff-delegations';

export interface StaffAccessFlows {
  grant: ReturnType<typeof createGrantPermissions>;
  revoke: ReturnType<typeof createRevokePermissions>;
  roles: ReturnType<typeof createApplyStaffRoles>;
  delegations: ReturnType<typeof createSetStaffDelegations>;
  reset: () => void;
  dispose: () => void;
}

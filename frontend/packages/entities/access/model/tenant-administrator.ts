import type { MyAccess } from './access.schema';

export type TenantAdministratorAccess = Pick<MyAccess, 'type' | 'roleCodes'> | null | undefined;

/**
 * The hotel's Owner and its managers hold tenant-wide authority, as the backend's
 * `AuthorizationPolicy.isTenantAdministrator`. UI affordance only; the backend authorizes every operation.
 */
export function isTenantAdministrator(access: TenantAdministratorAccess): boolean {
  return Boolean(
    access && (access.type === 'OWNER' || (access.type === 'STAFF' && access.roleCodes.includes('manager'))),
  );
}

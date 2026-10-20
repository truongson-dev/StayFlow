import type { MyAccess } from './access.schema';

/** UI affordance only. The backend authorizes every operation. */
export function hasPermission(
  access: Pick<MyAccess, 'permissionCodes'> | null | undefined,
  permissionCode: string,
): boolean {
  return access?.permissionCodes.includes(permissionCode) ?? false;
}

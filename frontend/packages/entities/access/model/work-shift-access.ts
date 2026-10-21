import type { MyAccess } from './access.schema';

/** Presentation snapshot: keep reads and personal actions outside duty. The server rechecks every write. */
export function accessDuringWorkShift(access: MyAccess | undefined, onDuty: boolean): MyAccess | undefined {
  if (!access || onDuty || access.type !== 'STAFF' || !access.requiresWorkShiftCodes?.length) return access;
  const dutyCodes = new Set(access.requiresWorkShiftCodes);
  return { ...access, permissionCodes: access.permissionCodes.filter((code) => !dutyCodes.has(code)) };
}

/** Staff workspace admission is independent of the permissions granted to that employee. */
export function requiresStaffWorkShift(access: MyAccess | undefined): boolean {
  return access?.type === 'STAFF' && !access.roleCodes.includes('manager');
}

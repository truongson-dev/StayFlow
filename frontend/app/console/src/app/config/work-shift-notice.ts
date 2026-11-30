import { requiresStaffWorkShift, type MyAccess } from '@repo/entities/access';

/**
 * Whether a screen tells the signed-in account to start a shift: only staff the server admits by shift (not managers,
 * who never clock in, and not Owners) and who are off duty. The server's own rule stays the single definition.
 */
export function mustStartShift(access: MyAccess | undefined, onDuty: boolean | undefined): boolean {
  return requiresStaffWorkShift(access) && onDuty === false;
}

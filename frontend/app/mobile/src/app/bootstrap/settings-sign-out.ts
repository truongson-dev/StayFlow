import { apiErrorCode } from '@repo/shared/api';

/** Settings alone promises to end duty; each operation owns its runtime transition. */
export async function signOutFromSettings(signOut: () => Promise<unknown>, stopWorkShift?: () => Promise<unknown>) {
  if (stopWorkShift) {
    try {
      await stopWorkShift();
    } catch (error) {
      // StopCurrentWorkShiftService uses missing() when the open shift no longer exists.
      if (apiErrorCode(error) !== 'STAFF_NOT_FOUND') throw error;
    }
  }
  await signOut();
}

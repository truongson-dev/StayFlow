import { apiErrorCode } from '@repo/shared/api';

/**
 * A request the server refused because the hotel has no usable plan (never assigned, or ended). The access read
 * carries the same state and drives the lock dialog, so a caller answers this refusal by asking for access again
 * instead of reporting an error.
 */
export function isSubscriptionLockError(error: unknown): boolean {
  const code = apiErrorCode(error);
  return code === 'SUBSCRIPTION_REQUIRED' || code === 'SUBSCRIPTION_EXPIRED';
}

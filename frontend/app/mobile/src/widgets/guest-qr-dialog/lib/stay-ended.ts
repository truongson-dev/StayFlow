import { apiErrorCode } from '@repo/shared/api';

/**
 * The stay was checked out (or otherwise ended) before its QR was handed over (CI-08): issuing answers 409
 * RESERVATION_EXPIRED and there is nothing left to hand over, so the step closes without an error.
 */
export function guestQrStayEnded(error: unknown): boolean {
  return apiErrorCode(error) === 'RESERVATION_EXPIRED';
}

import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import { earlyDepartureSchema, type EarlyDeparture } from './booking.schema';

/**
 * B30: the re-pricing `409 BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED` asks the desk to confirm before unused nights
 * leave the room charge; the amounts are absent for a desk without `billing.folio.read` (decision I9).
 */
export function earlyDepartureAsked(error: unknown): EarlyDeparture | null {
  if (
    !(error instanceof ApiRequestError) ||
    error.error.kind !== 'http' ||
    apiErrorCode(error) !== 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED'
  )
    return null;
  const parsed = earlyDepartureSchema.safeParse(error.error.params ?? {});
  return parsed.success ? parsed.data : null;
}

import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { guestCheckoutKeys, guestCheckoutRequestPath, guestCheckoutStatusSchema } from '@repo/entities/booking';
import { ApiRequestError, apiErrorCode, unwrapApiResult, type HttpClient } from '@repo/shared/api';

/**
 * Guest checkout request, contract 03-BOOKING §5 (`POST /api/booking/guest/checkout-request`, guest ACCESS JWT):
 * starts the booking checkout workflow with trigger GUEST, idempotently. The stay is taken from the JWT, so there is
 * no body. The contract names no response shape; any JSON object or an empty 204 counts as accepted.
 */
const acceptedSchema = z.looseObject({}).optional();

export interface RequestGuestCheckoutDependencies {
  /** The guest operation client, which carries the stay's ACCESS JWT. */
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
}

/** Starts the checkout, then rereads the stay's checkout status (entity `guestCheckoutStatusQueryOptions`). */
export function requestGuestCheckoutMutationOptions({
  client,
  queryClient,
  sessionScope,
}: RequestGuestCheckoutDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async () => {
      return unwrapApiResult(
        await client.request(guestCheckoutRequestPath, acceptedSchema, { method: 'POST', cache: 'no-store' }),
      );
    },
    onSuccess: async (response) => {
      // Current servers return the authoritative checkout receipt; retain it even if the refresh fails.
      const receipt = guestCheckoutStatusSchema.safeParse(response);
      if (receipt.success) queryClient.setQueryData(guestCheckoutKeys.status(sessionScope), receipt.data);
      await queryClient.invalidateQueries({ queryKey: guestCheckoutKeys.status(sessionScope) });
    },
  });
}

/**
 * How a refused request should leave the checkout action:
 * - `unavailable`: this stay is not a StayFlow booking (a QR-only stay, or the hotel runs another PMS), or the backend
 *   has no such endpoint yet (404); hide the action;
 * - `closed`: the backend names a terminal status (checked out, cancelled or no-show);
 * - `retry`: anything else, the guest may try again. A booking room still to arrive (`BOOKING_INVALID_STATE` with
 *   `params.reason` `ROOM_PENDING`) is one: once reception checks it in or removes it, the request goes through.
 */
export type GuestCheckoutFailure = 'unavailable' | 'closed' | 'retry';

const ROOM_PENDING = 'ROOM_PENDING';

export function guestCheckoutFailure(error: unknown): GuestCheckoutFailure {
  const failure = error instanceof ApiRequestError && error.error.kind === 'http' ? error.error : null;
  const code = apiErrorCode(error);
  if (failure?.status === 404 || code === 'BOOKING_PMS_MODE_EXTERNAL') return 'unavailable';
  if (code === 'BOOKING_INVALID_STATE') {
    if (failure?.params?.reason === ROOM_PENDING) return 'retry';
    const status = failure?.params?.status;
    return typeof status === 'string' && ['CHECKED_OUT', 'CANCELLED', 'NO_SHOW'].includes(status) ? 'closed' : 'retry';
  }
  return 'retry';
}

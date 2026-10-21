import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { reservationQrSchema } from '@repo/entities/reservation';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/** Credential result, never durable server state. Reset the observer after consumption. */
export interface GenerateReservationQrDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  reservationId: string;
}

export function generateReservationQrMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  reservationId,
}: GenerateReservationQrDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async () =>
      unwrapApiResult(
        await client.request(
          `/api/booking/accommodations/${encodeURIComponent(accommodationId)}/reservations/${encodeURIComponent(reservationId)}/qr`,
          reservationQrSchema,
          { method: 'POST', cache: 'no-store' },
        ),
      ),
    onSuccess: async () => {
      // QR generation appends activity but does not change reservation detail.
      await queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) });
    },
  });
}

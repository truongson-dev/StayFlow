import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { reservationSchema, reservationKeys } from '@repo/entities/reservation';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export interface CloseReservationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  reservationId: string;
}
export function closeReservationMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  reservationId,
}: CloseReservationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async () =>
      unwrapApiResult(
        await client.request(
          `/api/booking/accommodations/${encodeURIComponent(accommodationId)}/reservations/${encodeURIComponent(reservationId)}/close`,
          reservationSchema,
          { method: 'POST' },
        ),
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: reservationKeys.roomStays(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({
          queryKey: reservationKeys.detail(sessionScope, accommodationId, reservationId),
          exact: true,
        }),
        queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
      ]);
    },
  });
}

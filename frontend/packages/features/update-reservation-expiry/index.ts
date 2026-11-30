import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { reservationKeys, reservationSchema } from '@repo/entities/reservation';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/** Backend owns whole-second precision, future expiry and whether a stay can change. */
export const updateReservationExpirySchema = z.object({ expiresAt: z.iso.datetime({ offset: true }) });
export type UpdateReservationExpiry = z.infer<typeof updateReservationExpirySchema>;
export interface UpdateReservationExpiryDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  reservationId: string;
}

export function updateReservationExpiryMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  reservationId,
}: UpdateReservationExpiryDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: UpdateReservationExpiry) =>
      unwrapApiResult(
        await client.request(
          `/api/booking/accommodations/${encodeURIComponent(accommodationId)}/reservations/${encodeURIComponent(reservationId)}/expiry`,
          reservationSchema,
          { method: 'PATCH', json: updateReservationExpirySchema.parse(input) },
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

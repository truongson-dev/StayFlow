import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { bookingDetailSchema, bookingKeys, bookingPath } from '@repo/entities/booking';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export interface ConfirmBookingDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** HOLD → CONFIRMED; the hold deadline no longer applies. */
export function confirmBookingMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: ConfirmBookingDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (bookingId: string) =>
      unwrapApiResult(
        await client.request(
          bookingPath(accommodationId, `/bookings/${encodeURIComponent(bookingId)}/confirm`),
          bookingDetailSchema,
          { method: 'POST' },
        ),
      ),
    onSuccess: async (booking) => {
      queryClient.setQueryData(bookingKeys.detail(sessionScope, accommodationId, booking.id), booking);
      await queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) });
    },
  });
}

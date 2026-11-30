import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { bookingDetailSchema, bookingKeys, bookingPath } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { cancelBookingInputSchema, type CancelBookingInput } from './model/input';

export { cancelBookingFieldErrors, cancelBookingFieldOrder } from './model/field-errors';
export type { CancelBookingField } from './model/field-errors';

export { cancelBookingInputSchema, type CancelBookingInput } from './model/input';

export interface CancelBookingDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function cancelBookingMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CancelBookingDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CancelBookingInput) => {
      const { bookingId, ...body } = cancelBookingInputSchema.parse(input);
      return unwrapApiResult(
        await client.request(
          bookingPath(accommodationId, `/bookings/${encodeURIComponent(bookingId)}/cancel`),
          bookingDetailSchema,
          { method: 'POST', json: body },
        ),
      );
    },
    onSuccess: async (booking) => {
      queryClient.setQueryData(bookingKeys.detail(sessionScope, accommodationId, booking.id), booking);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: folioKeys.all(sessionScope, accommodationId) }),
      ]);
    },
  });
}

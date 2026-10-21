import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { reservationKeys, reservationPath, managedReservationSchema } from '@repo/entities/reservation';
import { taskKeys } from '@repo/entities/task';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { extendReservationInputSchema, type ExtendReservationInput } from './model/input';

export { extendReservationInputSchema, type ExtendReservationInput };
export { extendReservationFieldErrors, extendReservationFieldOrder } from './model/field-errors';
export type { ExtendReservationField } from './model/field-errors';

export interface ExtendReservationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function extendReservationMutationOptions(d: ExtendReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: ExtendReservationInput) => {
      const { reservationId, ...body } = extendReservationInputSchema.parse(input);
      return unwrapApiResult(
        await d.client.request(
          reservationPath(d.accommodationId, `/${encodeURIComponent(reservationId)}/extend`),
          managedReservationSchema,
          { method: 'POST', cache: 'no-store', json: body },
        ),
      );
    },
    onSettled: async () => {
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: reservationKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: folioKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: bookingKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: taskKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: staffKeys.activities(d.sessionScope, d.accommodationId) }),
      ]);
    },
  });
}

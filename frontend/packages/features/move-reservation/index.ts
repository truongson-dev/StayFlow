import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import {
  reservationKeys,
  reservationPath,
  managedReservationSchema,
  type ManagedReservation,
} from '@repo/entities/reservation';
import { taskKeys } from '@repo/entities/task';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export { moveReservationFieldErrors, moveReservationFieldOrder } from './model/field-errors';
export type { MoveReservationField } from './model/field-errors';

export const moveReservationInputSchema = z
  .object({
    reservationId: z.string().min(1),
    roomId: z.string().trim().min(1),
    reason: z.string().trim().min(1).max(500),
    rerate: z.boolean().optional(),
  })
  .strict();
export type MoveReservationInput = z.infer<typeof moveReservationInputSchema>;
export interface MoveReservationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Native re-rating requires captured nightly prices and a different room type; hourly stays retain their quote. */
export function canRerateReservationMove(
  target: { roomTypeId: string } | undefined,
  stay: Pick<ManagedReservation, 'roomTypeId' | 'ratePlan' | 'price'>,
) {
  return (
    !!target &&
    target.roomTypeId !== stay.roomTypeId &&
    stay.ratePlan !== 'HOUR' &&
    (stay.price?.nights.length ?? 0) > 0
  );
}

export function moveReservationMutationOptions(d: MoveReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: MoveReservationInput) => {
      const { reservationId, ...body } = moveReservationInputSchema.parse(input);
      return unwrapApiResult(
        await d.client.request(
          reservationPath(d.accommodationId, `/${encodeURIComponent(reservationId)}/move`),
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

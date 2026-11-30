import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { registeredReservationSchema, reservationKeys } from '@repo/entities/reservation';
import { propertyKeys } from '@repo/entities/property';
import { staffKeys } from '@repo/entities/staff';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export const registerReservationInputSchema = z
  .object({
    roomId: z.string().trim().min(1),
    expiresAt: z.iso.datetime({ offset: true }),
    startsAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((value) => !value.startsAt || Date.parse(value.expiresAt) > Date.parse(value.startsAt), {
    message: 'Check-out must be after check-in',
    path: ['expiresAt'],
  });
export type RegisterReservationInput = z.infer<typeof registerReservationInputSchema>;
export interface RegisterReservationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}
export function registerReservationMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: RegisterReservationDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: RegisterReservationInput) =>
      unwrapApiResult(
        await client.request(
          `/api/booking/accommodations/${encodeURIComponent(accommodationId)}/reservations`,
          registeredReservationSchema,
          { method: 'POST', cache: 'no-store', json: registerReservationInputSchema.parse(input) },
        ),
      ),
    onSuccess: async ({ reservation }) => {
      // Cache only the reservation. Its credential belongs to the current UI flow.
      queryClient.setQueryData(reservationKeys.detail(sessionScope, accommodationId, reservation.id), reservation);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({
          queryKey: propertyKeys.room(sessionScope, accommodationId, reservation.roomId),
        }),
        queryClient.invalidateQueries({ queryKey: reservationKeys.roomStays(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
      ]);
    },
  });
}

export {
  isRegistrationWindowValid,
  registrationRoomState,
  type RegistrationRoomContext,
} from './model/registration-policy';

export {
  registerReservationFieldErrors,
  registerReservationFieldOrder,
  reservationExpiryFieldErrors,
  reservationLookupFieldErrors,
  type RegisterReservationField,
} from './model/field-errors';

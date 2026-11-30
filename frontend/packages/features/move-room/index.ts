import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { bookingDetailSchema, bookingKeys, bookingPath } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { propertyKeys } from '@repo/entities/property';
import { reservationKeys } from '@repo/entities/reservation';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export {
  moveRerateApplies,
  moveTargets,
  type MoveCapacity,
  type MoveTargetGroup,
  type MovingRoom,
} from './model/move-targets';

/**
 * B39 in-house room move (`booking.stay.check_in`, plus `booking.booking.update` to re-rate); source:
 * booking/adapter/inbound/web/BookingStayController.kt (`POST /rooms/{bookingRoomId}/move`).
 *
 * ```text
 * IN_HOUSE row ─► another READY room free until check-out ─► old room DIRTY, new room OCCUPIED, same stay and folio
 *                  rerate: nights before today keep their price, the rest is quoted at the new room type
 * ```
 */
export const moveRoomInputSchema = z.object({
  bookingId: z.string().min(1),
  bookingRoomId: z.string().min(1),
  roomId: z.string().min(1),
  reason: z.string().trim().min(1).max(500),
  rerate: z.boolean().optional(),
});
export type MoveRoomInput = z.infer<typeof moveRoomInputSchema>;

export interface MoveRoomDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

export function moveRoomMutationOptions({ client, queryClient, sessionScope, accommodationId }: MoveRoomDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: MoveRoomInput) => {
      const { bookingId, bookingRoomId, ...body } = moveRoomInputSchema.parse(input);
      return unwrapApiResult(
        await client.request(
          bookingPath(
            accommodationId,
            `/bookings/${encodeURIComponent(bookingId)}/rooms/${encodeURIComponent(bookingRoomId)}/move`,
          ),
          bookingDetailSchema,
          { method: 'POST', json: body },
        ),
      );
    },
    onSuccess: async (booking, input) => {
      queryClient.setQueryData(bookingKeys.detail(sessionScope, accommodationId, booking.id), booking);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: reservationKeys.roomStays(sessionScope, accommodationId) }),
        ...(input.rerate
          ? [queryClient.invalidateQueries({ queryKey: folioKeys.all(sessionScope, accommodationId) })]
          : []),
      ]);
    },
  });
}

import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { saveRoomRate } from '@repo/features/configure-room-rate';
import { createConfigureRoomType } from '@repo/features/configure-room-type';
import type { RoomTypeSubmission, RoomTypeWorkflow } from '@/pages/owner-rooms';

/**
 * The room type steps of the room catalog: the room type feature with the price a new room type is saved with. A room
 * type cannot be booked until it has a price, so one save does both: create the room type, then replace its price
 * list. `onCreated` hands the room type to the screen before the prices are written; a retry then arrives with it in
 * `created` and only sends the prices. Both writes refresh the room type and price lists they touch.
 */
export function pricedRoomTypeWorkflow(queryClient: QueryClient): RoomTypeWorkflow {
  return ({ client, sessionScope, accommodationId, getScope }, onCreated) => {
    const roomTypes = createConfigureRoomType({ client, queryClient, sessionScope, accommodationId, getScope });
    const saveRate = saveRoomRate({ client, queryClient, sessionScope, accommodationId });
    return {
      reset: roomTypes.reset,
      mutations: {
        ...roomTypes.mutations,
        create: mutationOptions({
          retry: false,
          mutationFn: async ({ input, rate, created }: RoomTypeSubmission) => {
            const roomType = created ?? (await roomTypes.create(input));
            onCreated(roomType);
            if (rate) await saveRate({ roomTypeId: roomType.id, input: rate });
            return roomType;
          },
        }),
        update: mutationOptions({
          retry: false,
          mutationFn: ({ id, input }: { id: string; input: RoomTypeSubmission }) =>
            roomTypes.update({ id, input: input.input }),
        }),
      },
    };
  };
}

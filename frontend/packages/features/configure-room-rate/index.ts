import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { roomRateKeys, roomRatePath, roomTypeRateSchema } from '@repo/entities/pricing';
import { roomRateInputSchema, type RoomRateInput } from './model/input';

export { roomRateInputSchema, type RoomRateInput } from './model/input';
export * from './model/field-errors';
export * from './model/field-copy';

export interface ConfigureRoomRateDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

interface SaveRoomRate {
  roomTypeId: string;
  input: RoomRateInput;
}

function roomRateOperations({ client, queryClient, sessionScope, accommodationId }: ConfigureRoomRateDependencies) {
  return {
    request: async ({ roomTypeId, input }: SaveRoomRate) =>
      unwrapApiResult(
        await client.request(roomRatePath(accommodationId, roomTypeId), roomTypeRateSchema, {
          method: 'PUT',
          json: roomRateInputSchema.parse(input),
        }),
      ),
    refresh: () => queryClient.invalidateQueries({ queryKey: roomRateKeys.all(sessionScope, accommodationId) }),
  };
}

/** Replaces the whole price list of one room type (`PUT /room-type-rates/{roomTypeId}`). */
export function configureRoomRateMutationOptions(dependencies: ConfigureRoomRateDependencies) {
  const { request, refresh } = roomRateOperations(dependencies);
  return mutationOptions({ retry: false, mutationFn: request, onSuccess: refresh });
}

/**
 * The same replacement as one awaited step, for a flow that runs it after another write (a room type just created)
 * and must wait for the prices and the refreshed rate list before it is done.
 */
export function saveRoomRate(dependencies: ConfigureRoomRateDependencies) {
  const { request, refresh } = roomRateOperations(dependencies);
  return async (save: SaveRoomRate) => {
    const rate = await request(save);
    await refresh();
    return rate;
  };
}

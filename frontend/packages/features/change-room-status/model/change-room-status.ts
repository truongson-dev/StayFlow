import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { propertyKeys, roomSchema } from '@repo/entities/property';
import { taskKeys } from '@repo/entities/task';

export const changeRoomStatusSchema = z.object({
  id: z.string().min(1),
  statusId: z.string().min(1),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(1).max(500),
});
export type ChangeRoomStatusInput = z.infer<typeof changeRoomStatusSchema>;

export function createChangeRoomStatus({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
}) {
  const current = () => getScope() === sessionScope;
  const assertCurrent = () => {
    if (!current()) throw new ApiRequestError({ kind: 'aborted', message: 'Session scope changed' });
  };
  const invalidate = async (id: string) => {
    if (!current()) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
      queryClient.invalidateQueries({ queryKey: propertyKeys.room(sessionScope, accommodationId, id) }),
      queryClient.invalidateQueries({ queryKey: taskKeys.scope(sessionScope, accommodationId) }),
    ]);
  };
  return mutationOptions({
    retry: false,
    mutationFn: async (input: ChangeRoomStatusInput) => {
      assertCurrent();
      const { id, ...body } = changeRoomStatusSchema.parse(input);
      try {
        const room = unwrapApiResult(
          await client.request(
            `/api/property/accommodations/${encodeURIComponent(accommodationId)}/rooms/${encodeURIComponent(id)}/operational-status`,
            roomSchema,
            { method: 'POST', json: body },
          ),
        );
        assertCurrent();
        await invalidate(id);
        assertCurrent();
        return room;
      } catch (error: unknown) {
        if (error instanceof ApiRequestError && error.error.kind === 'http' && error.error.status === 409)
          await invalidate(id);
        throw error;
      }
    },
  });
}

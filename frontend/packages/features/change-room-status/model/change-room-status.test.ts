import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { propertyKeys } from '@repo/entities/property';
import { taskKeys } from '@repo/entities/task';
import { createChangeRoomStatus } from '../index';

const input = {
  id: 'room/1',
  statusId: 'dirty',
  expectedUpdatedAt: '2026-10-10T00:00:00Z',
  reason: '  Needs cleaning  ',
};
const room = {
  id: input.id,
  accommodationId: 'hotel/1',
  code: '101',
  name: null,
  roomTypeId: 'type',
  floorId: 'floor',
  roomStatusId: 'dirty',
  isActive: true,
  createdAt: input.expectedUpdatedAt,
  updatedAt: input.expectedUpdatedAt,
};
function setup(response: Response = Response.json(room)) {
  let scope: string | null = 'session';
  const fetcher = vi.fn(async () => response);
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const mutation = queryClient.getMutationCache().build(
    queryClient,
    createChangeRoomStatus({
      client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
      queryClient,
      sessionScope: 'session',
      accommodationId: 'hotel/1',
      getScope: () => scope,
    }),
  );
  return {
    mutation,
    fetcher,
    invalidate,
    leave: () => {
      scope = null;
    },
  };
}
describe('room operational status', () => {
  it('sends a reason and stale-write guard, then refreshes room and task state', async () => {
    const { mutation, fetcher, invalidate } = setup();
    await mutation.execute(input);
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.test/api/property/accommodations/hotel%2F1/rooms/room%2F1/operational-status',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          statusId: 'dirty',
          expectedUpdatedAt: input.expectedUpdatedAt,
          reason: 'Needs cleaning',
        }),
      }),
    );
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
      propertyKeys.roomLists('session', 'hotel/1'),
      propertyKeys.room('session', 'hotel/1', input.id),
      taskKeys.scope('session', 'hotel/1'),
    ]);
  });
  it('never submits an empty reason or a request after scope change', async () => {
    const { mutation, fetcher, leave } = setup();
    await expect(mutation.execute({ ...input, reason: ' ' })).rejects.toThrow();
    leave();
    await expect(mutation.execute(input)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('refreshes on conflict without silently replaying the status change', async () => {
    const { mutation, fetcher, invalidate } = setup(
      Response.json({ code: 'PROPERTY_ROOM_STALE', message: 'Stale' }, { status: 409 }),
    );
    await expect(mutation.execute(input)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledTimes(3);
  });
});

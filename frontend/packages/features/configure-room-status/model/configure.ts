import { createScopedOperation } from '@repo/shared/lib';
import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { roomStatusSchema, propertyKeys } from '@repo/entities/property';
import { staffKeys } from '@repo/entities/staff';
import { roomStatusInputSchema, type RoomStatusInput } from './input';

export interface ConfigureRoomStatusDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  /** Return the matching session scope only while this accommodation is selected;
   * return null after sign-out or scope change. App wiring must reset/dispose the
   * factory and its mutation observers when selection changes. */
  getScope: () => string | null;
}

/** CatalogWorkflow owns access, reference integrity, soft deletion and activity append. */
export function createConfigureRoomStatus({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: ConfigureRoomStatusDependencies) {
  const collection = `/api/property/accommodations/${encodeURIComponent(accommodationId)}/room-statuses`;
  const resource = (id: string) => `${collection}/${encodeURIComponent(z.string().min(1).parse(id))}`;
  const currentScope = () => (getScope() === sessionScope ? sessionScope : null);
  const assertCurrent = (signal?: AbortSignal) => {
    if (currentScope() === null || signal?.aborted)
      throw new ApiRequestError({ kind: 'aborted', message: 'Session scope changed' });
  };
  const invalidate = async (id?: string) => {
    if (currentScope() === null) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.roomStatusLists(sessionScope, accommodationId) }),
      ...(id
        ? [queryClient.invalidateQueries({ queryKey: propertyKeys.roomStatus(sessionScope, accommodationId, id) })]
        : []),
      // Every catalog write appends staff activity when the backend actor is STAFF.
      queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
    ]);
  };
  const createRaw = async (input: RoomStatusInput, signal: AbortSignal) => {
    assertCurrent(signal);
    const result = unwrapApiResult(
      await client.request(collection, roomStatusSchema, {
        signal,
        method: 'POST',
        json: roomStatusInputSchema.parse(input),
      }),
    );
    assertCurrent(signal);
    await invalidate(result.id);
    return result;
  };
  const updateRaw = async ({ id, input }: { id: string; input: RoomStatusInput }, signal: AbortSignal) => {
    assertCurrent(signal);
    const result = unwrapApiResult(
      await client.request(resource(id), roomStatusSchema, {
        signal,
        method: 'PUT',
        json: roomStatusInputSchema.parse(input),
      }),
    );
    assertCurrent(signal);
    await invalidate(id);
    return result;
  };
  const deleteRaw = async (id: string, signal: AbortSignal) => {
    assertCurrent(signal);
    try {
      const result = unwrapApiResult(
        await client.request(resource(id), roomStatusSchema, { signal, method: 'DELETE' }),
      );
      assertCurrent(signal);
      await invalidate(result.id);
      return result;
    } catch (error: unknown) {
      assertCurrent(signal);
      if (error instanceof ApiRequestError && error.error.kind === 'http' && error.error.status === 409)
        await invalidate(id);
      throw error;
    }
  };
  const operation = createScopedOperation({
    getScope: currentScope,
    execute: (run: (signal: AbortSignal) => Promise<ReturnType<typeof roomStatusSchema.parse>>, signal) => run(signal),
  });
  const create = (input: RoomStatusInput) => operation.execute((signal) => createRaw(input, signal));
  const update = (input: { id: string; input: RoomStatusInput }) =>
    operation.execute((signal) => updateRaw(input, signal));
  const deleteResource = (id: string) => operation.execute((signal) => deleteRaw(id, signal));
  return {
    reset: operation.reset,
    create,
    update,
    delete: deleteResource,
    mutations: {
      create: mutationOptions({ retry: false, mutationFn: create }),
      update: mutationOptions({ retry: false, mutationFn: update }),
      delete: mutationOptions({ retry: false, mutationFn: deleteResource }),
    },
  };
}

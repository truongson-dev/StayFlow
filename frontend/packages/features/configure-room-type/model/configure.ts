import { createScopedOperation } from '@repo/shared/lib';
import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { roomTypeSchema, propertyKeys } from '@repo/entities/property';
import { roomRateKeys } from '@repo/entities/pricing';
import { staffKeys } from '@repo/entities/staff';
import { roomTypeInputSchema, type RoomTypeInput } from './input';

export interface ConfigureRoomTypeDependencies {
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
export function createConfigureRoomType({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: ConfigureRoomTypeDependencies) {
  const collection = `/api/property/accommodations/${encodeURIComponent(accommodationId)}/room-types`;
  const resource = (id: string) => `${collection}/${encodeURIComponent(z.string().min(1).parse(id))}`;
  const currentScope = () => (getScope() === sessionScope ? sessionScope : null);
  const assertCurrent = (signal?: AbortSignal) => {
    if (currentScope() === null || signal?.aborted)
      throw new ApiRequestError({ kind: 'aborted', message: 'Session scope changed' });
  };
  const invalidate = async (id?: string) => {
    if (currentScope() === null) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.roomTypeLists(sessionScope, accommodationId) }),
      ...(id
        ? [queryClient.invalidateQueries({ queryKey: propertyKeys.roomType(sessionScope, accommodationId, id) })]
        : []),
      // The price list reads every room type of the hotel, so each write to one shows there too.
      queryClient.invalidateQueries({ queryKey: roomRateKeys.all(sessionScope, accommodationId) }),
      // Every catalog write appends staff activity when the backend actor is STAFF.
      queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
    ]);
  };
  const createRaw = async (input: RoomTypeInput, signal: AbortSignal) => {
    assertCurrent(signal);
    const result = unwrapApiResult(
      await client.request(collection, roomTypeSchema, {
        signal,
        method: 'POST',
        json: roomTypeInputSchema.parse(input),
      }),
    );
    assertCurrent(signal);
    await invalidate(result.id);
    return result;
  };
  const updateRaw = async ({ id, input }: { id: string; input: RoomTypeInput }, signal: AbortSignal) => {
    assertCurrent(signal);
    const result = unwrapApiResult(
      await client.request(resource(id), roomTypeSchema, {
        signal,
        method: 'PUT',
        json: roomTypeInputSchema.parse(input),
      }),
    );
    assertCurrent(signal);
    await invalidate(id);
    return result;
  };
  const deleteRaw = async (id: string, signal: AbortSignal) => {
    assertCurrent(signal);
    try {
      const result = unwrapApiResult(await client.request(resource(id), roomTypeSchema, { signal, method: 'DELETE' }));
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
    execute: (run: (signal: AbortSignal) => Promise<ReturnType<typeof roomTypeSchema.parse>>, signal) => run(signal),
  });
  const create = (input: RoomTypeInput) => operation.execute((signal) => createRaw(input, signal));
  const update = (input: { id: string; input: RoomTypeInput }) =>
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

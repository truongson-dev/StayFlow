import { createScopedOperation } from '@repo/shared/lib';
import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { roomSchema, propertyKeys } from '@repo/entities/property';
import { staffKeys } from '@repo/entities/staff';
import { roomInputSchema, type RoomInput } from './input';

export interface ConfigureRoomDependencies {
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
export function createConfigureRoom({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: ConfigureRoomDependencies) {
  const collection = `/api/property/accommodations/${encodeURIComponent(accommodationId)}/rooms`;
  const resource = (id: string) => `${collection}/${encodeURIComponent(z.string().min(1).parse(id))}`;
  const currentScope = () => (getScope() === sessionScope ? sessionScope : null);
  const assertCurrent = (signal?: AbortSignal) => {
    if (currentScope() === null || signal?.aborted)
      throw new ApiRequestError({ kind: 'aborted', message: 'Session scope changed' });
  };
  const invalidate = async (id?: string) => {
    if (currentScope() === null) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
      ...(id
        ? [queryClient.invalidateQueries({ queryKey: propertyKeys.room(sessionScope, accommodationId, id) })]
        : []),
      // Every catalog write appends staff activity when the backend actor is STAFF.
      queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
    ]);
  };
  const conflictOf = async (error: unknown, id: string) => {
    // A changed resource/reference needs a reread and explicit retry, never automatic replay.
    if (error instanceof ApiRequestError && error.error.kind === 'http' && error.error.status === 409)
      await invalidate(id);
  };
  const createRaw = async (input: RoomInput, signal: AbortSignal) => {
    assertCurrent(signal);
    const result = unwrapApiResult(
      await client.request(collection, roomSchema, { signal, method: 'POST', json: roomInputSchema.parse(input) }),
    );
    assertCurrent(signal);
    await invalidate(result.id);
    return result;
  };
  const updateRaw = async ({ id, input }: { id: string; input: RoomInput }, signal: AbortSignal) => {
    assertCurrent(signal);
    try {
      const result = unwrapApiResult(
        await client.request(resource(id), roomSchema, { signal, method: 'PUT', json: roomInputSchema.parse(input) }),
      );
      assertCurrent(signal);
      await invalidate(id);
      assertCurrent(signal);
      return result;
    } catch (error: unknown) {
      assertCurrent(signal);
      await conflictOf(error, id);
      throw error;
    }
  };
  const deleteRaw = async (id: string, signal: AbortSignal) => {
    assertCurrent(signal);
    try {
      const result = unwrapApiResult(await client.request(resource(id), roomSchema, { signal, method: 'DELETE' }));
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
  const activateRaw = async (id: string, signal: AbortSignal) => {
    assertCurrent(signal);
    try {
      const result = unwrapApiResult(
        await client.request(`${resource(id)}/activate`, roomSchema, { signal, method: 'POST' }),
      );
      assertCurrent(signal);
      await invalidate(result.id);
      return result;
    } catch (error: unknown) {
      assertCurrent(signal);
      await conflictOf(error, id);
      throw error;
    }
  };
  const operation = createScopedOperation({
    getScope: currentScope,
    execute: (run: (signal: AbortSignal) => Promise<ReturnType<typeof roomSchema.parse>>, signal) => run(signal),
  });
  const create = (input: RoomInput) => operation.execute((signal) => createRaw(input, signal));
  const update = (input: { id: string; input: RoomInput }) => operation.execute((signal) => updateRaw(input, signal));
  const deleteResource = (id: string) => operation.execute((signal) => deleteRaw(id, signal));
  const activate = (id: string) => operation.execute((signal) => activateRaw(id, signal));
  return {
    reset: operation.reset,
    create,
    update,
    delete: deleteResource,
    activate,
    mutations: {
      create: mutationOptions({ retry: false, mutationFn: create }),
      update: mutationOptions({ retry: false, mutationFn: update }),
      delete: mutationOptions({ retry: false, mutationFn: deleteResource }),
      activate: mutationOptions({ retry: false, mutationFn: activate }),
    },
  };
}

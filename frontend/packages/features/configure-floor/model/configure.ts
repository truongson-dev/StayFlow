import { createScopedOperation } from '@repo/shared/lib';
import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { floorSchema, propertyKeys } from '@repo/entities/property';
import { staffKeys } from '@repo/entities/staff';
import { floorInputSchema, type FloorInput } from './input';

export interface ConfigureFloorDependencies {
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
export function createConfigureFloor({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: ConfigureFloorDependencies) {
  const collection = `/api/property/accommodations/${encodeURIComponent(accommodationId)}/floors`;
  const resource = (id: string) => `${collection}/${encodeURIComponent(z.string().min(1).parse(id))}`;
  const currentScope = () => (getScope() === sessionScope ? sessionScope : null);
  const assertCurrent = (signal?: AbortSignal) => {
    if (currentScope() === null || signal?.aborted)
      throw new ApiRequestError({ kind: 'aborted', message: 'Session scope changed' });
  };
  const invalidate = async (id?: string) => {
    if (currentScope() === null) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: propertyKeys.floorLists(sessionScope, accommodationId) }),
      ...(id
        ? [queryClient.invalidateQueries({ queryKey: propertyKeys.floor(sessionScope, accommodationId, id) })]
        : []),
      // Every catalog write appends staff activity when the backend actor is STAFF.
      queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
    ]);
  };
  const createRaw = async (input: FloorInput, signal: AbortSignal) => {
    assertCurrent(signal);
    const result = unwrapApiResult(
      await client.request(collection, floorSchema, { signal, method: 'POST', json: floorInputSchema.parse(input) }),
    );
    assertCurrent(signal);
    await invalidate(result.id);
    return result;
  };
  const updateRaw = async ({ id, input }: { id: string; input: FloorInput }, signal: AbortSignal) => {
    assertCurrent(signal);
    const result = unwrapApiResult(
      await client.request(resource(id), floorSchema, { signal, method: 'PUT', json: floorInputSchema.parse(input) }),
    );
    assertCurrent(signal);
    await invalidate(id);
    return result;
  };
  const deleteRaw = async (id: string, signal: AbortSignal) => {
    assertCurrent(signal);
    try {
      const result = unwrapApiResult(await client.request(resource(id), floorSchema, { signal, method: 'DELETE' }));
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
    execute: (run: (signal: AbortSignal) => Promise<ReturnType<typeof floorSchema.parse>>, signal) => run(signal),
  });
  const create = (input: FloorInput) => operation.execute((signal) => createRaw(input, signal));
  const update = (input: { id: string; input: FloorInput }) => operation.execute((signal) => updateRaw(input, signal));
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

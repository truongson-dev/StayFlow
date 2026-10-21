import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { seasonKeys, seasonPath, seasonSchema } from '@repo/entities/pricing';
import { seasonInputSchema, type SeasonInput } from './model/input';

export { seasonInputSchema, type SeasonInput } from './model/input';
export * from './model/field-errors';

export interface ManageSeasonDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/**
 * Season writes. An edit sends every field, so clearing the room type widens the season to all types
 * (`roomTypeId: null` on PATCH). Deleting removes the season for good; the backend returns it one last time.
 */
export function manageSeasonMutations({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: ManageSeasonDependencies) {
  const refresh = () => queryClient.invalidateQueries({ queryKey: seasonKeys.all(sessionScope, accommodationId) });
  return {
    create: mutationOptions({
      retry: false,
      mutationFn: async (input: SeasonInput) =>
        unwrapApiResult(
          await client.request(seasonPath(accommodationId), seasonSchema, {
            method: 'POST',
            json: seasonInputSchema.parse(input),
          }),
        ),
      onSuccess: refresh,
    }),
    update: mutationOptions({
      retry: false,
      mutationFn: async ({ id, input }: { id: string; input: SeasonInput }) =>
        unwrapApiResult(
          await client.request(seasonPath(accommodationId, id), seasonSchema, {
            method: 'PATCH',
            json: seasonInputSchema.parse(input),
          }),
        ),
      onSuccess: refresh,
    }),
    remove: mutationOptions({
      retry: false,
      mutationFn: async (id: string) =>
        unwrapApiResult(await client.request(seasonPath(accommodationId, id), seasonSchema, { method: 'DELETE' })),
      onSuccess: refresh,
    }),
  };
}

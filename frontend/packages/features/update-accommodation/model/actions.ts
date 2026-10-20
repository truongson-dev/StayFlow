import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  accommodationInputSchema,
  accommodationSchema,
  propertyKeys,
  type AccommodationInput,
} from '@repo/entities/property';
import { staffKeys } from '@repo/entities/staff';

export interface UpdateAccommodationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
}
export function updateAccommodationMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: UpdateAccommodationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: AccommodationInput) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await client.request(
          `/api/property/accommodations/${encodeURIComponent(accommodationId)}`,
          accommodationSchema,
          { method: 'PUT', json: accommodationInputSchema.parse(input) },
        ),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: propertyKeys.accommodationLists(sessionScope) }),
        queryClient.invalidateQueries({
          queryKey: propertyKeys.accommodation(sessionScope, accommodationId),
          exact: true,
        }),
        queryClient.invalidateQueries({ queryKey: staffKeys.activities(sessionScope, accommodationId) }),
      ]);
      return result;
    },
  });
}

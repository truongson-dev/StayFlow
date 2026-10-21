import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { propertyKeys } from '@repo/entities/property';
import {
  createAccommodationInputSchema,
  createdAccommodationSchema,
  type CreateAccommodationInput,
} from './create-accommodation.schema';

export interface CreateAccommodationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
}
export function createAccommodationMutationOptions({
  client,
  queryClient,
  sessionScope,
  getScope,
}: CreateAccommodationDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: CreateAccommodationInput) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await client.request('/api/property/accommodations', createdAccommodationSchema, {
          method: 'POST',
          json: createAccommodationInputSchema.parse(input),
        }),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await queryClient.invalidateQueries({ queryKey: propertyKeys.accommodationLists(sessionScope) });
      return result;
    },
  });
}

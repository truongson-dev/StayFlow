import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { invalidateTaskQueries, taskPath, taskSchema } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';
import { serviceOrderKeys } from '@repo/entities/service-order';
import { closeGuestRequestInputSchema, type CloseGuestRequestInput } from './model/input';

export { closeGuestRequestInputSchema, type CloseGuestRequestInput } from './model/input';

export interface CloseGuestRequestDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Closes a guest request the hotel will not serve; a guest order it carries is cancelled with the same reason. */
export function closeGuestRequestMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: CloseGuestRequestDependencies) {
  return mutationOptions({
    retry: false,
    // Query, never a body: Android's expo/fetch sends a body-less POST as one byte the backend does not read.
    mutationFn: async (input: CloseGuestRequestInput & { id: string }) =>
      unwrapApiResult(
        await client.request(`${taskPath(accommodationId, input.id)}/close`, taskSchema, {
          method: 'POST',
          query: closeGuestRequestInputSchema.parse(input),
        }),
      ),
    onSuccess: async (task) => {
      await invalidateTaskQueries(queryClient, sessionScope, accommodationId, task.id);
      // Closing archives the guest chat and cancels a guest order the request carries; the DTO names neither.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationKeys.scope(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: serviceOrderKeys.scope(sessionScope, accommodationId) }),
      ]);
    },
  });
}

export { canCloseGuestRequest } from './model/eligibility';
export {
  closeGuestRequestFieldErrors,
  closeGuestRequestFieldOrder,
  type CloseGuestRequestField,
} from './model/field-errors';

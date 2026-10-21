import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { guestKeys, guestPath, identitySchema } from '@repo/entities/guest';
import { personPayload, type PersonDraft } from '@repo/entities/checkin-group';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export function updateDeclaredPersonMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({ identityId, draft }: { identityId: string; draft: PersonDraft }) =>
      unwrapApiResult(
        await client.request(
          guestPath(accommodationId, `/identities/${encodeURIComponent(identityId)}/declaration`),
          identitySchema,
          {
            method: 'PUT',
            json: personPayload(draft),
            cache: 'no-store',
          },
        ),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: guestKeys.all(sessionScope, accommodationId) });
    },
  });
}

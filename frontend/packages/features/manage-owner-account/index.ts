import { mutationOptions } from '@tanstack/react-query';
import { ownerAccountStatusPath } from '@repo/entities/agency';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export function changeOwnerAccountStatusMutationOptions({
  client,
  sessionScope,
  getScope,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async ({ ownerId, active }: { ownerId: string; active: boolean }) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      unwrapApiResult(
        await client.requestVoid(ownerAccountStatusPath(ownerId), {
          method: 'PUT',
          json: { active },
          cache: 'no-store',
        }),
      );
      if (getScope() !== sessionScope) throw new Error('Session changed');
    },
  });
}

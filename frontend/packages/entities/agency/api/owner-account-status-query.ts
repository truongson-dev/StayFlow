import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { ownerAccountStatusSchema } from '../model/owner-account-status.schema';

export const ownerAccountStatusPath = (ownerId: string) =>
  `/api/authentication/owners/${encodeURIComponent(z.string().min(1).parse(ownerId))}/status`;
export const ownerAccountKeys = {
  status: (scope: string, ownerId: string) => ['owner-account-status', scope, ownerId] as const,
};

export function ownerAccountStatusQueryOptions(client: HttpClient, scope: string, ownerId: string) {
  return queryOptions({
    queryKey: ownerAccountKeys.status(scope, ownerId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(ownerAccountStatusPath(ownerId), ownerAccountStatusSchema, { signal, cache: 'no-store' }),
      ),
  });
}

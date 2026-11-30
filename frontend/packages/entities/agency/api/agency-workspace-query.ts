import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { agencyWorkspaceSchema } from '../model/agency-workspace.schema';
import { agencyKeys } from './agency-query';
export function agencyWorkspaceQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: [...agencyKeys.all(scope), 'workspace'],
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request('/api/agency/workspace', agencyWorkspaceSchema, { signal })),
    refetchInterval: 15000,
  });
}

import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { agencyClientAssignmentSchema, type AgencyClientKind } from '../model/client-assignment.schema';
import { agencyKeys } from './agency-query';
export function agencyClientAssignmentsQueryOptions(
  client: HttpClient,
  scope: string,
  kind: AgencyClientKind,
  targetId: string,
) {
  return queryOptions({
    queryKey: [...agencyKeys.all(scope), 'assignments', kind, targetId],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/agency/workspace/assignments', agencyClientAssignmentSchema.array(), {
          signal,
          query: { kind, targetId },
        }),
      ),
    refetchInterval: 15000,
  });
}

import { z } from 'zod';
import { agencyMemberSchema } from '../model/agency-workspace.schema';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { agencyPageSchema, type Agency } from '../model/agency.schema';
export const agencyKeys = {
  all: (scope: string) => ['agency', scope] as const,
};
export function agencyCollectionQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: [...agencyKeys.all(scope), 'collection'],
    queryFn: async ({ signal }) => {
      const items: Agency[] = [];
      for (let page = 0; ; page++) {
        signal.throwIfAborted();
        const result = unwrapApiResult(
          await client.request('/api/agency/organizations', agencyPageSchema, {
            signal,
            query: { page, size: 100 },
          }),
        );
        items.push(...result.items);
        if (!result.hasNext) return items;
      }
    },
    refetchInterval: 15000,
  });
}

export function agencyOrganizationMembersQueryOptions(client: HttpClient, scope: string, organizationId: string) {
  return queryOptions({
    queryKey: [...agencyKeys.all(scope), 'members', organizationId],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(
          `/api/agency/organizations/${encodeURIComponent(organizationId)}/members`,
          z.array(agencyMemberSchema),
          { signal },
        ),
      ),
  });
}

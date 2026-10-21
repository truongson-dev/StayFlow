import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { trialRequestPageSchema, type TrialRequestStatus } from '../model/trial-request.schema';
export const trialRequestKeys = { all: (scope: string) => ['trial-request', scope] as const };
export const trialRequestPath = (id?: string) => `/api/support/trial-requests${id ? '/' + encodeURIComponent(id) : ''}`;
export interface TrialRequestFilters {
  mine?: boolean;
  status?: TrialRequestStatus;
  search?: string;
  from?: string;
  to?: string;
}
export function trialRequestPageQueryOptions(
  client: HttpClient,
  scope: string,
  filters: TrialRequestFilters,
  page = 0,
  size = 20,
) {
  return queryOptions({
    queryKey: [...trialRequestKeys.all(scope), 'page', filters, page, size],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(trialRequestPath(), trialRequestPageSchema, { query: { ...filters, page, size }, signal }),
      ),
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });
}
export function trialRequestColumnQueryOptions(client: HttpClient, scope: string, filters: TrialRequestFilters) {
  return infiniteQueryOptions({
    queryKey: [...trialRequestKeys.all(scope), 'column', filters],
    initialPageParam: 0,
    queryFn: async ({ signal, pageParam }) =>
      unwrapApiResult(
        await client.request(trialRequestPath(), trialRequestPageSchema, {
          query: { ...filters, page: pageParam, size: 20 },
          signal,
        }),
      ),
    getNextPageParam: (last) => (last.hasNext ? last.page + 1 : undefined),
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });
}

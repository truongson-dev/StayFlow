import { queryOptions, skipToken } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { ProcessActivity } from '../model/process-map';
import { createProcessMapApi } from './process-map-api';
export const processMapKeys = {
  scope: (scope: string, accommodationId: string) => ['process-map', scope, accommodationId] as const,
  list: (scope: string, accommodationId: string) => [...processMapKeys.scope(scope, accommodationId), 'list'] as const,
  map: (scope: string, accommodationId: string, processId: string) =>
    [...processMapKeys.scope(scope, accommodationId), 'map', processId] as const,
  /** The map read without insights. */
  layout: (scope: string, accommodationId: string, processId: string) =>
    [...processMapKeys.map(scope, accommodationId, processId), 'layout'] as const,
  /** Every period's report of one process. */
  report: (scope: string, accommodationId: string, processId: string) =>
    [...processMapKeys.scope(scope, accommodationId), 'report', processId] as const,
  activity: (scope: string, accommodationId: string, processId: string) =>
    [...processMapKeys.scope(scope, accommodationId), 'activity', processId] as const,
};
export function processSummariesQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  includeInsights = true,
) {
  return queryOptions({
    queryKey: includeInsights
      ? processMapKeys.list(scope, accommodationId)
      : [...processMapKeys.list(scope, accommodationId), 'catalog'],
    queryFn: ({ signal }) => createProcessMapApi(client).list(accommodationId, signal, includeInsights),
  });
}
export function processMapQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  processId: string,
  includeInsights = true,
) {
  return queryOptions({
    queryKey: includeInsights
      ? processMapKeys.map(scope, accommodationId, processId)
      : processMapKeys.layout(scope, accommodationId, processId),
    queryFn: ({ signal }) => createProcessMapApi(client).read(accommodationId, processId, signal, includeInsights),
  });
}
/** There is no REST read for activity: the subscription is the only writer of this cache entry. */
export function processActivityQueryOptions(scope: string, accommodationId: string, processId: string) {
  return queryOptions<ProcessActivity>({
    queryKey: processMapKeys.activity(scope, accommodationId, processId),
    queryFn: skipToken,
    staleTime: Infinity,
  });
}

import { queryOptions } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult } from '@repo/shared/api';
import { cashAnalyticsSchema, demandAnalyticsSchema, guestAnalyticsSchema } from '../model/analytics.schema';
import { analyticsQuery, asWholeDays, type AnalyticsRange } from '../model/analytics-range';
import { reportingPaths, type ReportReadDependencies } from './report-query';

/** The figures cover weeks and months, so a minute-old answer is as good as a new one when tabs are switched back and forth. */
const analyticsStaleTime = 60_000;

/** The backend's reasons for refusing a range, each a fault of the range itself that a retry cannot mend. */
const rangeErrorCodes: ReadonlySet<string> = new Set([
  'REPORTING_ANALYTICS_RANGE_ORDER',
  'REPORTING_ANALYTICS_RANGE_FUTURE',
  'REPORTING_ANALYTICS_RANGE_TOO_LONG',
]);

export const isAnalyticsRangeError = (error: unknown) =>
  error instanceof ApiRequestError && error.error.kind === 'http' && rangeErrorCodes.has(error.error.code ?? '');

export type AnalyticsKind = 'guests' | 'cash' | 'demand';

export const analyticsKeys = {
  one: (sessionScope: string, accommodationId: string, kind: AnalyticsKind, query: { from: string; to: string }) =>
    ['report', sessionScope, accommodationId, 'analytics', kind, query.from, query.to] as const,
};

/** Who came: nationality, age, gender and booking source of the range against the span of the same length before it. */
export function guestAnalyticsQueryOptions(
  { client, sessionScope, accommodationId }: ReportReadDependencies,
  range: AnalyticsRange,
  timeZone: string,
) {
  const query = analyticsQuery(range, timeZone);
  return queryOptions({
    queryKey: analyticsKeys.one(sessionScope, accommodationId, 'guests', query),
    staleTime: analyticsStaleTime,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(reportingPaths.analyticsGuests(accommodationId), guestAnalyticsSchema, {
          query,
          signal,
        }),
      ),
  });
}

/** Cash book only; the backend refuses a hotel that keeps its books in another PMS. */
export function cashAnalyticsQueryOptions(
  { client, sessionScope, accommodationId }: ReportReadDependencies,
  range: AnalyticsRange,
  timeZone: string,
) {
  const query = analyticsQuery(range, timeZone);
  return queryOptions({
    queryKey: analyticsKeys.one(sessionScope, accommodationId, 'cash', query),
    staleTime: analyticsStaleTime,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(reportingPaths.analyticsCash(accommodationId), cashAnalyticsSchema, {
          query,
          signal,
        }),
      ),
  });
}

/** Works per date: the times of [range] are ignored, so a change of time alone asks nothing new. */
export function demandAnalyticsQueryOptions(
  { client, sessionScope, accommodationId }: ReportReadDependencies,
  range: AnalyticsRange,
  timeZone: string,
) {
  const query = analyticsQuery(asWholeDays(range), timeZone);
  return queryOptions({
    queryKey: analyticsKeys.one(sessionScope, accommodationId, 'demand', query),
    staleTime: analyticsStaleTime,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(reportingPaths.analyticsDemand(accommodationId), demandAnalyticsSchema, {
          query,
          signal,
        }),
      ),
  });
}

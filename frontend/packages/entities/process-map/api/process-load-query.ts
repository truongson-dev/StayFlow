import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { processMapKeys } from './process-map-query';
import { processPeriodKey, processPeriodQuery, type ProcessPeriod } from './process-period';

const count = z.number().int().nonnegative();

/** One hour of the day with at least one case; counts are sums across the days of the window, split by how the case read. */
const hourSchema = z.object({
  /** Hour of day (0-23) the case started, in the hotel's time zone. */
  hour: z.number().int().min(0).max(23),
  good: count,
  watch: count,
  warn: count,
  bad: count,
  /** Cases with no standard time to be judged by. */
  none: count,
});

export const processLoadSchema = z.object({
  processId: z.string(),
  /** Hotel days the window covers. */
  days: z.number().int().positive(),
  totalCases: count,
  /** Only the hours that have cases, ascending; an hour without cases is absent, not zero. */
  hours: z.array(hourSchema),
});
export type ProcessLoad = z.infer<typeof processLoadSchema>;
export type ProcessLoadHour = ProcessLoad['hours'][number];

export interface ProcessLoadRequest {
  accommodationId: string;
  processId: string;
  period: ProcessPeriod;
}

export function processLoadPath(accommodationId: string) {
  return `/api/analytic/accommodations/${encodeURIComponent(accommodationId)}/process-load`;
}

export function processLoadQueryOptions(client: HttpClient, scope: string, request: ProcessLoadRequest) {
  const { accommodationId, processId, period } = request;
  return queryOptions({
    queryKey: [...processMapKeys.scope(scope, accommodationId), 'load', processId, processPeriodKey(period)],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(processLoadPath(accommodationId), processLoadSchema, {
          signal,
          cache: 'no-store',
          query: { processId, ...processPeriodQuery(period) },
        }),
      ),
    refetchInterval: 30000,
  });
}

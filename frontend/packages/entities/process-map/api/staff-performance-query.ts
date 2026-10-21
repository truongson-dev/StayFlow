import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { processMapKeys } from './process-map-query';
import { processPeriodKey, processPeriodQuery, type ProcessPeriod } from './process-period';

const workSchema = z.object({
  taskId: z.string(),
  caseId: z.string(),
  processId: z.string(),
  elementId: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});

export const staffPerformanceSchema = z.object({
  from: z.string(),
  until: z.string(),
  bucketMinutes: z.number().int().positive(),
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      roleCodes: z.array(z.string()).default([]),
      onDuty: z.boolean(),
      shiftStartedAt: z.string().nullable(),
      shiftEndsAt: z.string().nullable(),
      openCount: z.number().int().nonnegative(),
      completedCount: z.number().int().nonnegative(),
      meanSeconds: z.number().nullable(),
      currentLoadPercent: z.number().int().nonnegative(),
      averageLoadPercent: z.number().int().nonnegative().nullable(),
      peakLoadPercent: z.number().int().nonnegative().nullable(),
      series: z.array(z.object({ at: z.string(), loadPercent: z.number().int().nonnegative() })),
      openWork: z.array(workSchema),
      recentWork: z.array(workSchema),
    }),
  ),
});
export type StaffPerformance = z.infer<typeof staffPerformanceSchema>;
export type StaffPerformanceItem = StaffPerformance['items'][number];
export type StaffPerformanceWork = StaffPerformanceItem['openWork'][number];

export function staffPerformanceQueryOptions(
  client: HttpClient,
  scope: string,
  hotelId: string,
  period: ProcessPeriod,
) {
  return queryOptions({
    queryKey: [...processMapKeys.scope(scope, hotelId), 'staff-performance', processPeriodKey(period)],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(
          `/api/analytic/accommodations/${encodeURIComponent(hotelId)}/staff-performance`,
          staffPerformanceSchema,
          { signal, cache: 'no-store', query: processPeriodQuery(period) },
        ),
      ),
    refetchInterval: 30000,
  });
}

import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { processMapPath } from './process-map-api';
import { processMapKeys } from './process-map-query';
import { processPeriodKey, processPeriodQuery, type ProcessPeriod } from './process-period';

const reportBinSchema = z.object({
  lowerBoundSeconds: z.number().nonnegative(),
  upperBoundSeconds: z.number().positive().nullable(),
  count: z.number().int().nonnegative(),
});

export const processReportSchema = z.object({
  processVersion: z.number().int().positive(),
  from: z.string(),
  until: z.string(),
  /** Null means this report has no SLA evidence; it is not a claim that all visits met the SLA. */
  slaAvailable: z.boolean().nullable().default(null),
  available: z.boolean().default(true),
  dailyRows: z
    .array(
      z.object({
        statDate: z.string(),
        elementId: z.string(),
        metricType: z.enum(['WAITING', 'PROCESSING']),
        sampleCount: z.number().int().nonnegative(),
        totalDurationMs: z.number().nonnegative(),
        durationBins: z.array(reportBinSchema),
        bandCounts: z.array(z.number().int().nonnegative()).default([]),
      }),
    )
    .default([]),
  caseDaily: z
    .array(
      z.object({
        statDate: z.string(),
        sampleCount: z.number().int().positive(),
        totalDurationMs: z.number().nonnegative(),
      }),
    )
    .default([]),
  endDate: z.string().nullable().default(null),
  standards: z
    .array(
      z.object({
        elementId: z.string(),
        metricType: z.enum(['WAITING', 'PROCESSING']),
        selectedKind: z.enum(['MANUAL', 'BEST', 'RECENT']).nullable(),
        referenceSeconds: z.number().positive().nullable(),
        manualSeconds: z.number().positive().nullable(),
        bestSeconds: z.number().positive().nullable(),
        recentSeconds: z.number().positive().nullable(),
        warningBands: z.array(z.number().int().positive()),
      }),
    )
    .default([]),
  active: z
    .array(
      z.object({
        caseId: z.string(),
        instanceId: z.string(),
        elementId: z.string(),
        metricType: z.enum(['WAITING', 'PROCESSING']),
        elapsedSeconds: z.number().nonnegative(),
        historicalMeanSeconds: z.number().nonnegative().nullable(),
        percentOfHistoricalMean: z.number().nullable(),
        thresholdSeconds: z.number().positive().nullable(),
        slow: z.boolean().nullable(),
      }),
    )
    .default([]),
  rows: z.array(
    z.object({
      elementId: z.string(),
      completedVisits: z.number().int().nonnegative(),
      medianSeconds: z.number().nonnegative().nullable(),
      p95Seconds: z.number().nonnegative().nullable(),
      meanSeconds: z.number().nonnegative().nullable(),
      sampleCount: z.number().int().nonnegative(),
      durationBins: z.array(reportBinSchema),
      metricType: z.enum(['WAITING', 'PROCESSING']).default('PROCESSING'),
    }),
  ),
});
export type ProcessReport = z.infer<typeof processReportSchema>;

export function processReportQueryOptions(
  client: HttpClient,
  scope: string,
  hotelId: string,
  processId: string,
  period: ProcessPeriod,
) {
  return queryOptions({
    queryKey: [...processMapKeys.report(scope, hotelId, processId), processPeriodKey(period)],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(`${processMapPath(hotelId, processId)}/report`, processReportSchema, {
          signal,
          cache: 'no-store',
          query: processPeriodQuery(period),
        }),
      ),
    staleTime: 60000,
    refetchInterval: 60000,
  });
}

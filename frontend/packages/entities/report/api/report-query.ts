import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { dashboardSchema, nightAuditSchema, reportCatalogSchema, reportSchema } from '../model/report.schema';

const root = (accommodationId: string) => `/api/reporting/accommodations/${encodeURIComponent(accommodationId)}`;
export const reportingPaths = {
  dashboard: (accommodationId: string) => `${root(accommodationId)}/dashboard`,
  catalog: (accommodationId: string) => `${root(accommodationId)}/reports`,
  report: (accommodationId: string, key: string) => `${root(accommodationId)}/reports/${encodeURIComponent(key)}`,
  export: (accommodationId: string, key: string) =>
    `${root(accommodationId)}/reports/${encodeURIComponent(key)}/export`,
  nightAudit: (accommodationId: string) => `${root(accommodationId)}/night-audit`,
  analyticsGuests: (accommodationId: string) => `${root(accommodationId)}/analytics/guests`,
  analyticsCash: (accommodationId: string) => `${root(accommodationId)}/analytics/cash`,
  analyticsDemand: (accommodationId: string) => `${root(accommodationId)}/analytics/demand`,
};

/** Inclusive business-day range; omitted bounds take the backend default (the last 30 days). */
export interface ReportRange {
  from?: string;
  to?: string;
  lowStock?: boolean;
}

export const reportKeys = {
  all: (sessionScope: string, accommodationId: string) => ['report', sessionScope, accommodationId] as const,
  dashboard: (sessionScope: string, accommodationId: string, date: string | null) =>
    ['report', sessionScope, accommodationId, 'dashboard', date] as const,
  catalog: (sessionScope: string, accommodationId: string) =>
    ['report', sessionScope, accommodationId, 'catalog'] as const,
  report: (sessionScope: string, accommodationId: string, key: string, range: ReportRange) =>
    [
      'report',
      sessionScope,
      accommodationId,
      'report',
      key,
      range.from ?? null,
      range.to ?? null,
      ...(range.lowStock ? ['low-stock'] : []),
    ] as const,
  nightAudit: (sessionScope: string, accommodationId: string, date: string | null) =>
    ['report', sessionScope, accommodationId, 'night-audit', date] as const,
};

export interface ReportReadDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}

/** `date` null asks for today in the hotel time zone. */
export function dashboardQueryOptions(
  { client, sessionScope, accommodationId }: ReportReadDependencies,
  date: string | null,
) {
  return queryOptions({
    queryKey: reportKeys.dashboard(sessionScope, accommodationId, date),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(reportingPaths.dashboard(accommodationId), dashboardSchema, {
          query: { date: date ?? undefined },
          signal,
        }),
      ),
    refetchInterval: 15_000,
  });
}

export function reportCatalogQueryOptions({ client, sessionScope, accommodationId }: ReportReadDependencies) {
  return queryOptions({
    queryKey: reportKeys.catalog(sessionScope, accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(reportingPaths.catalog(accommodationId), reportCatalogSchema, { signal })),
    staleTime: Infinity,
  });
}

export function reportQueryOptions(
  { client, sessionScope, accommodationId }: ReportReadDependencies,
  key: string,
  range: ReportRange,
) {
  return queryOptions({
    queryKey: reportKeys.report(sessionScope, accommodationId, key, range),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(reportingPaths.report(accommodationId, key), reportSchema, {
          query: { from: range.from, to: range.to, ...(range.lowStock ? { lowStock: true } : {}) },
          signal,
        }),
      ),
  });
}

/** Read-only check list; nothing is closed or posted. `date` null asks for today in the hotel time zone. */
export function nightAuditQueryOptions(
  { client, sessionScope, accommodationId }: ReportReadDependencies,
  date: string | null,
) {
  return queryOptions({
    queryKey: reportKeys.nightAudit(sessionScope, accommodationId, date),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(reportingPaths.nightAudit(accommodationId), nightAuditSchema, {
          query: { date: date ?? undefined },
          signal,
        }),
      ),
  });
}

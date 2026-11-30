import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { processMapKeys } from './process-map-query';
import { processPeriodKey, processPeriodQuery, type ProcessPeriod } from './process-period';

/** RUNNING and UNKNOWN have not ended; UNKNOWN is a process whose definition draws no end event, so completion cannot be told. */
export const processCaseStatusSchema = z.enum(['RUNNING', 'COMPLETED', 'ABORTED', 'UNKNOWN']);
export type ProcessCaseStatus = z.infer<typeof processCaseStatusSchema>;
export type ProcessCaseStatusFilter = ProcessCaseStatus | 'ALL';

const elementSchema = z.object({ elementId: z.string(), label: z.string().nullable() });

const visitSchema = z.object({
  elementId: z.string(),
  label: z.string().nullable(),
  /** BPMN element name as drawn (`userTask`, `exclusiveGateway`, ...); null when the definition does not draw it. */
  elementType: z.string().nullable(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  assigneeId: z.string().nullable(),
  assigneeName: z.string().nullable(),
});

const caseSchema = z.object({
  caseId: z.string(),
  processId: z.string(),
  processName: z.string(),
  status: processCaseStatusSchema,
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  /** Wall-clock seconds to the end, or to now while running; null when the case has no known end. */
  durationSeconds: z.number().int().nonnegative().nullable(),
  /** Where an open case stands; null once it ended. */
  currentStep: elementSchema.nullable(),
  /** The `reason` the abort recorded, such as `stay_ended` or `idle_timeout`. */
  abortReason: z.string().nullable(),
  assigneeId: z.string().nullable(),
  assigneeName: z.string().nullable(),
  taskId: z.string().nullable(),
  /** Visits in the whole case; `steps` keeps the latest ones. */
  stepCount: z.number().int().nonnegative(),
  steps: z.array(visitSchema),
});

export const processCasesSchema = z.object({
  from: z.string(),
  until: z.string(),
  total: z.number().int().nonnegative(),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  items: z.array(caseSchema),
});
export type ProcessCases = z.infer<typeof processCasesSchema>;
export type ProcessCaseItem = ProcessCases['items'][number];
export type ProcessCaseVisit = ProcessCaseItem['steps'][number];

export interface ProcessCasesRequest {
  /** Omit for the cases of every active process. */
  processId?: string;
  /** Defaults to the last 7 days. */
  period?: ProcessPeriod;
  status?: ProcessCaseStatusFilter;
  /** Matches a case id prefix, a step name or id the case passed, or the name of who held it. */
  search?: string;
  page?: number;
  size?: number;
}

export function processCasesPath(hotelId: string) {
  return `/api/analytic/accommodations/${encodeURIComponent(hotelId)}/process-cases`;
}

export function processCasesQueryOptions(
  client: HttpClient,
  scope: string,
  hotelId: string,
  request: ProcessCasesRequest = {},
) {
  const { processId, period = { days: 7 }, status = 'ALL', page = 0, size = 20 } = request;
  const search = request.search?.trim() || undefined;
  return queryOptions({
    queryKey: [
      ...processMapKeys.scope(scope, hotelId),
      'cases',
      processId ?? null,
      processPeriodKey(period),
      status,
      search ?? null,
      page,
      size,
    ],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(processCasesPath(hotelId), processCasesSchema, {
          signal,
          cache: 'no-store',
          query: { processId, ...processPeriodQuery(period), status, q: search, page, size },
        }),
      ),
    refetchInterval: 30000,
  });
}

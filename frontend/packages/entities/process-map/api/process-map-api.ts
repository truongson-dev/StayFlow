import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { processMapSchema, processSummaryListSchema } from '../model/process-map';
export function processMapsPath(accommodationId: string) {
  return `/api/analytic/accommodations/${encodeURIComponent(accommodationId)}/process-maps`;
}
export function processMapPath(accommodationId: string, processId: string) {
  return `${processMapsPath(accommodationId)}/${encodeURIComponent(processId)}`;
}
export function processMapStreamPath(accommodationId: string, processId: string) {
  return `${processMapPath(accommodationId, processId)}/stream`;
}
export function createProcessMapApi(client: HttpClient) {
  return {
    async list(accommodationId: string, signal?: AbortSignal, includeInsights = true) {
      return unwrapApiResult(
        await client.request(processMapsPath(accommodationId), processSummaryListSchema, {
          signal,
          cache: 'no-store',
          query: { insights: includeInsights ? undefined : false },
        }),
      );
    },
    async read(accommodationId: string, processId: string, signal?: AbortSignal, includeInsights = true) {
      return unwrapApiResult(
        await client.request(processMapPath(accommodationId, processId), processMapSchema, {
          signal,
          cache: 'no-store',
          query: { insights: includeInsights ? undefined : false },
        }),
      );
    },
  };
}

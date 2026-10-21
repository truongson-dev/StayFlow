import { mutationOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { reportingPaths } from '@repo/entities/report';

export interface ExportReportDependencies {
  client: HttpClient;
  accommodationId: string;
}

/** Inclusive business-day range of the export; the page always sends the range it shows. */
export interface ExportReportInput {
  key: string;
  from: string;
  to: string;
  lowStock?: boolean;
}

/**
 * Report workbook (`GET /reports/{key}/export`, xlsx). The transport hands back the body only, so the file name
 * repeats the backend's `Content-Disposition` name, `<key>_<from>_<to>.xlsx`. Saving the file is the app's job.
 */
export function exportReportMutationOptions({ client, accommodationId }: ExportReportDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async ({ key, from, to, lowStock }: ExportReportInput) => ({
      blob: unwrapApiResult(
        await client.requestBlob(reportingPaths.export(accommodationId, key), {
          query: { from, to, ...(lowStock ? { lowStock: true } : {}) },
          headers: { accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
        }),
      ),
      filename: `${key}_${from}_${to}.xlsx`,
    }),
  });
}
export * from './model/field-errors';

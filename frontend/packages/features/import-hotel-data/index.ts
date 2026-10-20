import { mutationOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  dataImportPaths,
  importReportSchema,
  type ImportReport,
  type ImportRow,
  type ImportSource,
} from '@repo/entities/data-import';

export interface ImportHotelDataDependencies {
  client: HttpClient;
  accommodationId: string;
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Upper bounds of each call, so no step waits forever. The backend answers well inside them: its own limits are 60 s
 * for the understanding of a file from another system and 60 s for the transaction of an import.
 */
export const IMPORT_TIMEOUT_MS = { template: 60_000, preview: 150_000, apply: 100_000, readFile: 60_000 } as const;

/** The template (`GET /template`): the hotel's records already filled in. The file name repeats the backend's. */
export function downloadImportTemplateMutationOptions({ client, accommodationId }: ImportHotelDataDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async () => ({
      blob: unwrapApiResult(
        await client.requestBlob(dataImportPaths.template(accommodationId), {
          headers: { accept: XLSX },
          signal: AbortSignal.timeout(IMPORT_TIMEOUT_MS.template),
        }),
      ),
      filename: 'stayflow-mau-nhap-du-lieu.xlsx',
    }),
  });
}

export interface PreviewImportInput {
  file: File;
  source: ImportSource;
}

/** Reads the file and reports what an import would do (`POST /preview`); nothing is saved. */
export function previewImportMutationOptions({ client, accommodationId }: ImportHotelDataDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async ({ file, source }: PreviewImportInput): Promise<ImportReport> => {
      const body = new FormData();
      body.set('source', source);
      body.set('file', file, file.name);
      return unwrapApiResult(
        await client.request(dataImportPaths.preview(accommodationId), importReportSchema, {
          method: 'POST',
          body,
          signal: AbortSignal.timeout(IMPORT_TIMEOUT_MS.preview),
        }),
      );
    },
  });
}

/**
 * Imports the rows a preview listed (`POST /apply`). The backend checks them again, and saves all of them or none
 * (`applied` tells which).
 */
export function applyImportMutationOptions({ client, accommodationId }: ImportHotelDataDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (rows: readonly ImportRow[]): Promise<ImportReport> =>
      unwrapApiResult(
        await client.request(dataImportPaths.apply(accommodationId), importReportSchema, {
          method: 'POST',
          json: { rows },
          signal: AbortSignal.timeout(IMPORT_TIMEOUT_MS.apply),
        }),
      ),
  });
}

/**
 * What the system read of a file from another system, as a StayFlow template with the cells to fill coloured
 * (`POST /read-file`). The rows it sends are the ones the preview gave back, so the file is never sent again and
 * nothing is saved; the backend judges them once more only to know which cells to colour. The file name repeats the
 * backend's.
 */
export function downloadReadFileMutationOptions({ client, accommodationId }: ImportHotelDataDependencies) {
  return mutationOptions({
    retry: false,
    mutationFn: async (rows: readonly ImportRow[]) => ({
      blob: unwrapApiResult(
        await client.requestBlob(dataImportPaths.readFile(accommodationId), {
          method: 'POST',
          json: { rows },
          headers: { accept: XLSX },
          signal: AbortSignal.timeout(IMPORT_TIMEOUT_MS.readFile),
        }),
      ),
      filename: 'stayflow-du-lieu-da-doc.xlsx',
    }),
  });
}

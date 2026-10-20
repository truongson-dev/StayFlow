import { describe, expect, it } from 'vitest';
import type { ImportRow } from '@repo/entities/data-import';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import {
  applyImportMutationOptions,
  downloadImportTemplateMutationOptions,
  downloadReadFileMutationOptions,
  previewImportMutationOptions,
} from './index';

const readRows: ImportRow[] = [
  { sheet: 'FLOORS', number: 2, cells: { FLOOR_CODE: 'T1', FLOOR_NAME: 'Tầng 1' } },
  { sheet: 'ROOMS', number: 2, cells: { ROOM_CODE: '101' } },
];
const report = {
  applied: false,
  add: 1,
  change: 0,
  unchanged: 0,
  error: 0,
  errors: [],
  rows: [{ sheet: 'FLOORS', number: 2, cells: { FLOOR_CODE: 'T1', FLOOR_NAME: 'Tầng 1' } }],
  readRows,
  skipped: [],
};

describe('import hotel data', () => {
  it('downloads the template of the hotel', async () => {
    const seen: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        seen.push(String(url));
        return new Response(new Blob(['PK']));
      },
    });
    const file = await downloadImportTemplateMutationOptions({ client, accommodationId: 'hotel/1' }).mutationFn!(
      undefined,
      undefined as never,
    );
    expect(seen).toEqual(['https://api.test/api/dataimport/accommodations/hotel%2F1/template']);
    expect(file.filename).toBe('stayflow-mau-nhap-du-lieu.xlsx');
    expect(await file.blob.text()).toBe('PK');
  });

  it('sends the file and its source as a form and reads the report', async () => {
    let sent: { url: string; method?: string; form: FormData } | undefined;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        sent = { url: String(url), method: init?.method, form: init?.body as FormData };
        return Response.json(report);
      },
    });
    const file = new File(['PK'], 'du-lieu.xlsx');
    const result = await previewImportMutationOptions({ client, accommodationId: 'hotel' }).mutationFn!(
      { file, source: 'EXTERNAL' },
      undefined as never,
    );
    expect(sent?.url).toBe('https://api.test/api/dataimport/accommodations/hotel/preview');
    expect(sent?.method).toBe('POST');
    expect(sent?.form.get('source')).toBe('EXTERNAL');
    expect((sent?.form.get('file') as File).name).toBe('du-lieu.xlsx');
    expect(result.rows).toHaveLength(1);
  });

  it('sends back the previewed rows to apply them', async () => {
    let body: unknown;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (_url, init) => {
        body = JSON.parse(String(init?.body));
        return Response.json({ ...report, applied: true });
      },
    });
    const result = await applyImportMutationOptions({ client, accommodationId: 'hotel' }).mutationFn!(
      report.rows,
      undefined as never,
    );
    expect(body).toEqual({ rows: report.rows });
    expect(result.applied).toBe(true);
  });

  it('sends the rows read back and receives the file read, without sending the file again', async () => {
    let sent: { url: string; method?: string; body: unknown; accept?: string | null } | undefined;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        sent = {
          url: String(url),
          method: init?.method,
          body: JSON.parse(String(init?.body)),
          accept: new Headers(init?.headers).get('accept'),
        };
        return new Response(new Blob(['PK']));
      },
    });
    const file = await downloadReadFileMutationOptions({ client, accommodationId: 'hotel' }).mutationFn!(
      readRows,
      undefined as never,
    );
    expect(sent).toMatchObject({
      url: 'https://api.test/api/dataimport/accommodations/hotel/read-file',
      method: 'POST',
      body: { rows: readRows },
    });
    expect(sent?.accept).toContain('spreadsheetml');
    expect(file.filename).toBe('stayflow-du-lieu-da-doc.xlsx');
    expect(await file.blob.text()).toBe('PK');
  });

  it('rejects with the backend code instead of reading an error as a report', async () => {
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({ code: 'DATA_IMPORT_PMS_MODE_EXTERNAL', message: 'x' }, { status: 409 }),
    });
    await expect(
      previewImportMutationOptions({ client, accommodationId: 'hotel' }).mutationFn!(
        { file: new File(['x'], 'a.xlsx'), source: 'TEMPLATE' },
        undefined as never,
      ),
    ).rejects.toBeInstanceOf(ApiRequestError);
  });

  it('bounds every call with a deadline signal', async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (_url, init) => {
        signals.push(init?.signal);
        return init?.method === 'POST' ? Response.json(report) : new Response(new Blob(['PK']));
      },
    });
    const dependencies = { client, accommodationId: 'hotel' };
    await downloadImportTemplateMutationOptions(dependencies).mutationFn!(undefined, undefined as never);
    await previewImportMutationOptions(dependencies).mutationFn!(
      { file: new File(['x'], 'a.xlsx'), source: 'TEMPLATE' },
      undefined as never,
    );
    await applyImportMutationOptions(dependencies).mutationFn!([], undefined as never);
    await downloadReadFileMutationOptions(dependencies).mutationFn!(readRows, undefined as never);
    expect(signals).toHaveLength(4);
    for (const signal of signals) {
      expect(signal).toBeInstanceOf(AbortSignal);
      expect(signal?.aborted).toBe(false);
    }
  });
});

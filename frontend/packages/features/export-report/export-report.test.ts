import { describe, expect, it } from 'vitest';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import { exportReportMutationOptions } from './index';

describe('export report', () => {
  it('downloads the workbook of the shown range and names it like the backend', async () => {
    const seen: { url: string; accept: string | null }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        seen.push({ url: String(url), accept: new Headers(init?.headers).get('accept') });
        return new Response(new Blob(['PK'], { type: 'application/octet-stream' }), {
          headers: { 'content-disposition': 'attachment; filename="revenue-daily_2026-09-24_2026-09-25.xlsx"' },
        });
      },
    });
    const file = await exportReportMutationOptions({ client, accommodationId: 'hotel/1' }).mutationFn!(
      { key: 'revenue-daily', from: '2026-09-24', to: '2026-09-25' },
      undefined as never,
    );
    expect(seen).toEqual([
      {
        url: 'https://api.test/api/reporting/accommodations/hotel%2F1/reports/revenue-daily/export?from=2026-09-24&to=2026-09-25',
        accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    ]);
    expect(file.filename).toBe('revenue-daily_2026-09-24_2026-09-25.xlsx');
    expect(await file.blob.text()).toBe('PK');
  });

  it('rejects with the backend error code instead of saving an error page', async () => {
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({ code: 'REPORTING_INVALID_INPUT', message: 'range' }, { status: 400 }),
    });
    await expect(
      exportReportMutationOptions({ client, accommodationId: 'hotel' }).mutationFn!(
        { key: 'occupancy', from: '2025-01-01', to: '2026-09-25' },
        undefined as never,
      ),
    ).rejects.toBeInstanceOf(ApiRequestError);
  });
});

it('keeps historical low-stock export on the same backend predicate as the list', async () => {
  let seen = '';
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) => {
      seen = String(url);
      return new Response('PK');
    },
  });
  await exportReportMutationOptions({ client, accommodationId: 'hotel' }).mutationFn!(
    { key: 'inventory', from: '2026-10-01', to: '2026-10-01', lowStock: true },
    undefined as never,
  );
  expect(new URL(seen).searchParams.get('lowStock')).toBe('true');
  expect(new URL(seen).searchParams.get('from')).toBe('2026-10-01');
  expect(new URL(seen).searchParams.get('to')).toBe('2026-10-01');
});

import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import {
  processReportQueryOptions,
  processReportSchema,
  type ProcessPeriod,
  type ProcessReport,
} from '@repo/entities/process-map';
import { useShownProcessReports } from './use-shown-process-reports';

const client = createHttpClient({ baseUrl: 'https://api.test', fetcher: async () => new Response('{}') });
const report = (from: string) =>
  processReportSchema.parse({ processVersion: 1, from, until: '2026-10-27T10:00:00Z', rows: [] });

/** Server rendering reads the cache and fetches nothing: each frame is one render of the page's reports. */
function play(cache: QueryClient, frames: Array<{ chosen: ProcessPeriod; ids?: string[] }>) {
  const shown: Array<Array<{ from?: string; pending: boolean }>> = [];
  function Harness() {
    const [index, setIndex] = useState(0);
    const frame = frames[index]!;
    const reports = useShownProcessReports({
      client,
      sessionScope: 's',
      accommodationId: 'h',
      processIds: frame.ids ?? ['P'],
      chosen: frame.chosen,
    });
    shown[index] = reports.map((query) => ({ from: query.data?.from, pending: query.isPending }));
    if (index < frames.length - 1) setIndex(index + 1);
    return null;
  }
  renderToStaticMarkup(createElement(QueryClientProvider, { client: cache }, createElement(Harness)));
  return shown;
}

function seeded(entries: Array<[ProcessPeriod, ProcessReport]>, processId = 'P') {
  const cache = new QueryClient();
  for (const [period, data] of entries)
    cache.setQueryData(processReportQueryOptions(client, 's', 'h', processId, period).queryKey, data);
  return cache;
}

describe('reports on screen', () => {
  it('keeps the last span on screen while the chosen one has not answered, then follows it', () => {
    const cache = seeded([[{ days: 7 }, report('week')]]);
    const [first] = play(cache, [{ chosen: { days: 7 } }]);
    expect(first).toEqual([{ from: 'week', pending: false }]);

    // Choosing 30 days, which the cache does not hold: the week stays instead of an empty page.
    expect(play(cache, [{ chosen: { days: 7 } }, { chosen: { days: 30 } }])[1]).toEqual([
      { from: 'week', pending: false },
    ]);

    cache.setQueryData(processReportQueryOptions(client, 's', 'h', 'P', { days: 30 }).queryKey, report('month'));
    expect(play(cache, [{ chosen: { days: 7 } }, { chosen: { days: 30 } }])[1]).toEqual([
      { from: 'month', pending: false },
    ]);
  });

  it("shows nothing for a process it never read, rather than another process's report", () => {
    const cache = seeded([[{ days: 7 }, report('week')]]);
    const [first] = play(cache, [{ chosen: { days: 7 }, ids: ['Other'] }]);
    expect(first).toEqual([{ from: undefined, pending: true }]);
  });

  it('settles on the chosen span when its read failed, so a failure is never held back', () => {
    // A failed read is retried on mount only by a live page; here it is what the chosen span answered.
    const cache = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    cache.setQueryData(processReportQueryOptions(client, 's', 'h', 'P', { days: 7 }).queryKey, report('week'));
    const key = processReportQueryOptions(client, 's', 'h', 'P', { days: 30 }).queryKey;
    cache
      .getQueryCache()
      .build(cache, { queryKey: key })
      .setState({
        status: 'error',
        error: new Error('down'),
        fetchStatus: 'idle',
      });
    expect(play(cache, [{ chosen: { days: 7 } }, { chosen: { days: 30 } }])[1]).toEqual([
      { from: undefined, pending: false },
    ]);
  });
});

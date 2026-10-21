import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { processMapKeys } from './process-map-query';
import { processReportQueryOptions, processReportSchema } from './process-report-query';
import { processWorkforceQueryOptions } from './process-workforce-query';

const report = {
  processVersion: 1,
  from: '2026-10-19T00:00:00Z',
  until: '2026-10-26T00:00:00Z',
  slaAvailable: null,
  rows: [
    {
      elementId: 'Task_A',
      completedVisits: 2,
      medianSeconds: 10,
      p95Seconds: 19,
      meanSeconds: 10,
      sampleCount: 2,
      durationBins: [
        { lowerBoundSeconds: 0, upperBoundSeconds: 1, count: 1 },
        { lowerBoundSeconds: 1, upperBoundSeconds: 2, count: 0 },
      ],
    },
  ],
};

describe('process report and workforce contracts', () => {
  it('keeps nullable quantiles, unavailable state and an overflow bin distinct from zero', () => {
    const parsed = processReportSchema.parse({
      ...report,
      available: false,
      rows: [
        {
          ...report.rows[0],
          medianSeconds: null,
          p95Seconds: null,
          durationBins: [{ lowerBoundSeconds: 1800, upperBoundSeconds: null, count: 2 }],
        },
      ],
    });
    expect(parsed.available).toBe(false);
    expect(parsed.rows[0]?.medianSeconds).toBeNull();
    expect(parsed.rows[0]?.durationBins[0]?.upperBoundSeconds).toBeNull();
    expect(parsed.dailyRows).toEqual([]);
  });

  it('preserves actual mean and server bins while keeping unavailable SLA unknown', () => {
    expect(processReportSchema.parse(report)).toMatchObject({
      slaAvailable: null,
      rows: [{ meanSeconds: 10, sampleCount: 2, durationBins: report.rows[0]!.durationBins }],
    });
  });

  it('reads a report under the session and accommodation scope', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(report));
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher });
    const cache = new QueryClient();
    const result = await cache.fetchQuery(
      processReportQueryOptions(client, 'session', 'h/1', 'Process A', { days: 7 }),
    );
    expect(result.rows[0]?.sampleCount).toBe(2);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/h%2F1/process-maps/Process%20A/report?days=7',
    );
    expect(cache.getQueryData([...processMapKeys.scope('other', 'h/1'), 'report', 'Process A', '7'])).toBeUndefined();

    await cache.fetchQuery(
      processReportQueryOptions(client, 'session', 'h/1', 'Process A', {
        days: 3,
        from: '2026-10-10',
        to: '2026-10-12',
      }),
    );
    expect(String(fetcher.mock.calls[1]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/h%2F1/process-maps/Process%20A/report?from=2026-10-10&to=2026-10-12',
    );
    cache.clear();
  });

  it('keeps workforce page, filter and current staff facts in the process-scoped request', async () => {
    const response = {
      items: [
        {
          id: 'staff-1',
          name: 'Mai',
          roleCodes: ['housekeeper'],
          onDuty: true,
          shiftStartedAt: '2026-10-26T08:00:00Z',
          shiftEndsAt: '2026-10-26T16:00:00Z',
          completedSince: '2026-10-26T08:00:00Z',
          completedCount: 1,
          completed: [{ taskId: 'task-1', caseId: 'case-1', elementId: 'Task_A', completedAt: '2026-10-26T09:00:00Z' }],
        },
      ],
      page: 1,
      size: 10,
      hasNext: false,
      observedAt: '2026-10-26T10:00:00Z',
    };
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(response));
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher });
    const cache = new QueryClient();
    const result = await cache.fetchQuery(
      processWorkforceQueryOptions(client, 'session', 'hotel', 'Process_A', 1, true, 10),
    );
    expect(result.items[0]?.completedCount).toBe(1);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/hotel/process-maps/Process_A/workforce?page=1&size=10&onDuty=true',
    );
    cache.clear();
  });
});

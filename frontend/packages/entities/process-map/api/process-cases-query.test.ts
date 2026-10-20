import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { processCasesQueryOptions, processCasesSchema } from './process-cases-query';

const page = {
  from: '2026-10-26T00:00:00Z',
  until: '2026-10-26T10:00:00Z',
  total: 3,
  page: 0,
  size: 20,
  items: [
    {
      caseId: 'case-1',
      processId: 'Process_GuestServiceRequest',
      processName: 'Yêu cầu phòng',
      status: 'RUNNING',
      startedAt: '2026-10-26T09:00:00Z',
      endedAt: null,
      durationSeconds: 3600,
      currentStep: { elementId: 'Task_PerformService', label: null },
      abortReason: null,
      assigneeId: 'staff-1',
      assigneeName: 'Mai',
      taskId: 'task-1',
      stepCount: 1,
      steps: [
        {
          elementId: 'Task_PerformService',
          label: null,
          elementType: null,
          startedAt: '2026-10-26T09:10:00Z',
          completedAt: null,
          assigneeId: 'staff-1',
          assigneeName: null,
        },
      ],
    },
  ],
};

describe('process case list contract', () => {
  it('keeps an open case without an end or a duration distinct from a finished one', () => {
    const parsed = processCasesSchema.parse({
      ...page,
      items: [{ ...page.items[0], status: 'UNKNOWN', durationSeconds: null }],
    });
    expect(parsed.items[0]?.status).toBe('UNKNOWN');
    expect(parsed.items[0]?.endedAt).toBeNull();
    expect(parsed.items[0]?.durationSeconds).toBeNull();
    expect(processCasesSchema.safeParse({ ...page, items: [{ ...page.items[0], status: 'DONE' }] }).success).toBe(
      false,
    );
  });

  it('sends the filters under the hotel scope and omits the ones left unset', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(page));
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher });
    const cache = new QueryClient();
    const result = await cache.fetchQuery(
      processCasesQueryOptions(client, 'session', 'h/1', {
        processId: 'Process_Checkout',
        period: { days: 30 },
        status: 'RUNNING',
        search: ' 101 ',
        page: 2,
        size: 10,
      }),
    );
    expect(result.items[0]?.caseId).toBe('case-1');
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/h%2F1/process-cases?processId=Process_Checkout&days=30&status=RUNNING&q=101&page=2&size=10',
    );

    await cache.fetchQuery(processCasesQueryOptions(client, 'session', 'h/1'));
    expect(String(fetcher.mock.calls[1]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/h%2F1/process-cases?days=7&status=ALL&page=0&size=20',
    );

    await cache.fetchQuery(
      processCasesQueryOptions(client, 'session', 'h/1', { period: { days: 3, from: '2026-10-10', to: '2026-10-12' } }),
    );
    expect(String(fetcher.mock.calls[2]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/h%2F1/process-cases?from=2026-10-10&to=2026-10-12&status=ALL&page=0&size=20',
    );
    cache.clear();
  });
});

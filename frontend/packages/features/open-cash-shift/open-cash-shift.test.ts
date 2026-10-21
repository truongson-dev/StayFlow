import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { openCashShiftMutationOptions } from './index';

const shift = {
  id: 'cs-1',
  businessDate: '2026-09-25',
  sequence: 1,
  modeAtOpen: 'DAILY',
  status: 'OPEN',
  openingCash: 2000000,
  cashIn: 0,
  cashOut: 0,
  entryCount: 0,
  expectedCash: 2000000,
  countedCash: null,
  variance: null,
  countedDenominations: null,
  closeMethod: null,
  openNote: null,
  handoverNote: null,
  openedBy: { type: 'STAFF', id: 's-1' },
  closedBy: null,
  openedAt: '2026-09-25T01:00:00Z',
  closedAt: null,
  overdue: false,
};
function harness(body: unknown, status = 201) {
  const cache = new QueryClient();
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), init });
      return Response.json(body, { status });
    },
  });
  const deps = { client, queryClient: cache, sessionScope: 's', accommodationId: 'acc-1' };
  return { cache, requests, deps };
}

describe('open cash shift', () => {
  it('posts the opening cash and refreshes the current shift', async () => {
    const { cache, requests, deps } = harness(shift);
    const current = cashShiftKeys.current('s', 'acc-1');
    cache.setQueryData(current, {});
    await new MutationObserver(cache, openCashShiftMutationOptions(deps)).mutate({ openingCash: 2000000 });
    expect(requests[0]?.url).toBe('https://api.test/api/finance/accommodations/acc-1/cash-shifts');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ openingCash: 2000000 });
    expect(cache.getQueryState(current)?.isInvalidated).toBe(true);
  });
});

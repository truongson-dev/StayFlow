import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { closeCashShiftInputSchema, closeCashShiftMutationOptions } from './index';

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

describe('close cash shift', () => {
  it('posts the banknote count and handover note', async () => {
    const { cache, requests, deps } = harness({ ...shift, status: 'CLOSED', closeMethod: 'MANUAL' }, 200);
    const current = cashShiftKeys.current('s', 'acc-1');
    cache.setQueryData(current, {});
    await new MutationObserver(cache, closeCashShiftMutationOptions(deps)).mutate({
      shiftId: 'cs-1',
      closeMethod: 'MANUAL',
      countedDenominations: { '500000': 4 },
      handoverNote: 'Giao ca tối',
    });
    expect(requests[0]?.url).toBe('https://api.test/api/finance/accommodations/acc-1/cash-shifts/cs-1/close');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      closeMethod: 'MANUAL',
      countedDenominations: { '500000': 4 },
      handoverNote: 'Giao ca tối',
    });
    expect(cache.getQueryState(current)?.isInvalidated).toBe(true);
  });

  it('rejects an unknown banknote before any request', async () => {
    const { cache, requests, deps } = harness(shift);
    await expect(
      new MutationObserver(cache, closeCashShiftMutationOptions(deps)).mutate({
        shiftId: 'cs-1',
        closeMethod: 'MANUAL',
        countedDenominations: { '300000': 1 },
      }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });

  it('counts notes on a manual close only', () => {
    const close = { shiftId: 'cs-1' };
    expect(closeCashShiftInputSchema.safeParse({ ...close, closeMethod: 'MANUAL' }).success).toBe(false);
    expect(
      closeCashShiftInputSchema.safeParse({
        ...close,
        closeMethod: 'QUICK_SYSTEM',
        countedDenominations: { '500000': 1 },
      }).success,
    ).toBe(false);
    expect(closeCashShiftInputSchema.safeParse({ ...close, closeMethod: 'QUICK_SYSTEM' }).success).toBe(true);
    expect(
      closeCashShiftInputSchema.safeParse({ ...close, closeMethod: 'MANUAL', countedDenominations: {} }).success,
    ).toBe(true);
  });
});

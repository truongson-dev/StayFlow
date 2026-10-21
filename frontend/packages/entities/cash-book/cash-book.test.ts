import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  canVoidCashEntry,
  cashEntryCollectionQueryOptions,
  cashEntrySchema,
  cashSummaryQueryOptions,
  cashBusinessDateQueryOptions,
  currentCashSummaryQueryOptions,
  voidCashEntryResultSchema,
} from '.';

const cashEntry = (id: string, change: object = {}) => ({
  id,
  shiftId: 'shift-1',
  businessDate: '2026-09-25',
  direction: 'IN',
  group: 'SERVICE',
  amount: 150000,
  method: 'CASH',
  refType: null,
  refId: null,
  originReservationId: 'room-1',
  note: null,
  status: 'POSTED',
  voidReason: null,
  voidedAt: null,
  voidedBy: null,
  voidOfId: null,
  createdBy: { type: 'STAFF', id: 'staff-1' },
  createdAt: '2026-09-25T02:00:00Z',
  ...change,
});

it('binds current cash amounts to the server accounting date even when it changes between reads', async () => {
  let date = '2026-09-25';
  const calls: URL[] = [];
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url) => {
      calls.push(new URL(String(url)));
      if (calls.length === 1) {
        const observed = date;
        date = '2026-09-26';
        return Response.json({ businessDate: observed });
      }
      return Response.json({ totalIn: 110000, totalOut: 0, net: 110000, byGroup: [], byMethod: [] });
    },
  });
  const qc = new QueryClient();
  const d = { client, sessionScope: 'session', accommodationId: 'hotel' };
  const result = await qc.fetchQuery(currentCashSummaryQueryOptions(d));
  expect(date).toBe('2026-09-26');
  expect(result.businessDate).toBe('2026-09-25');
  expect(result.summary.totalIn).toBe(110000);
  expect(calls[0]!.pathname).toBe('/api/finance/accommodations/hotel/cash-entries/business-date');
  expect(Object.fromEntries(calls[1]!.searchParams)).toEqual({ from: '2026-09-25', to: '2026-09-25' });
  expect(cashBusinessDateQueryOptions({ ...d, accommodationId: 'other' }).queryKey).not.toEqual(
    cashBusinessDateQueryOptions(d).queryKey,
  );
  qc.clear();
});

it('does not silently fall back to the device calendar when the accounting date cannot be read', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ businessDate: 'not-a-date' }));
  const qc = new QueryClient();
  await expect(
    qc.fetchQuery(
      currentCashSummaryQueryOptions({
        client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
        sessionScope: 's',
        accommodationId: 'h',
      }),
    ),
  ).rejects.toBeDefined();
  expect(fetcher).toHaveBeenCalledOnce();
  qc.clear();
});

it('parses backend cash entries and rejects fractional money or unknown groups', () => {
  expect(cashEntrySchema.parse(cashEntry('a')).amount).toBe(150000);
  expect(cashEntrySchema.safeParse(cashEntry('a', { amount: 1.5 })).success).toBe(false);
  expect(cashEntrySchema.safeParse(cashEntry('a', { group: 'TIP' })).success).toBe(false);
  expect(
    voidCashEntryResultSchema.parse({
      voided: cashEntry('a', { status: 'VOID', voidReason: 'typo', voidedAt: '2026-09-25T03:00:00Z' }),
      reversal: cashEntry('b', { direction: 'OUT', refType: 'CASH_ENTRY_VOID', refId: 'a', voidOfId: 'a' }),
    }).reversal.voidOfId,
  ).toBe('a');
});

it('offers void only for posted entries the cash book owns', () => {
  expect(canVoidCashEntry(cashEntrySchema.parse(cashEntry('a')))).toBe(true);
  expect(canVoidCashEntry(cashEntrySchema.parse(cashEntry('a', { refType: 'TASK', refId: 't' })))).toBe(true);
  for (const change of [
    { status: 'VOID', voidReason: 'x', voidedAt: '2026-09-25T03:00:00Z' },
    { refType: 'PAYMENT', refId: 'p' },
    { refType: 'DEBT_SETTLEMENT', refId: 'd' },
    { refType: 'SERVICE_ORDER', refId: 'o' },
    { refType: 'INVENTORY_DOCUMENT', refId: 'i' },
    { refType: 'CASH_ENTRY_VOID', refId: 'x', voidOfId: 'x' },
  ])
    expect(canVoidCashEntry(cashEntrySchema.parse(cashEntry('a', change)))).toBe(false);
});

it('collects every page of one filter and sends filters as query parameters', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ items: [cashEntry('a')], page: 0, size: 100, hasNext: true }))
    .mockResolvedValueOnce(
      Response.json({ items: [cashEntry('a'), cashEntry('b')], page: 1, size: 100, hasNext: false }),
    )
    .mockResolvedValueOnce(
      Response.json({
        totalIn: 300000,
        totalOut: 0,
        net: 300000,
        byGroup: [{ group: 'SERVICE', direction: 'IN', amount: 300000 }],
        byMethod: [{ method: 'CASH', direction: 'IN', amount: 300000 }],
      }),
    );
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  const d = { client, sessionScope: 's', accommodationId: 'h/1' };
  const entries = await queryClient.fetchQuery(
    cashEntryCollectionQueryOptions(d, { direction: 'IN', from: '2026-09-01', to: '2026-09-25' }),
  );
  expect(entries.map((entry) => entry.id)).toEqual(['a', 'b']);
  const first = new URL(String(fetcher.mock.calls[0]?.[0]));
  expect(first.pathname).toBe('/api/finance/accommodations/h%2F1/cash-entries');
  expect(Object.fromEntries(first.searchParams)).toEqual({
    direction: 'IN',
    from: '2026-09-01',
    to: '2026-09-25',
    page: '0',
    size: '100',
  });
  const summary = await queryClient.fetchQuery(
    cashSummaryQueryOptions(d, { from: '2026-09-25', to: '2026-09-25', method: 'CASH', shiftId: 'sh1' }),
  );
  expect(summary.net).toBe(300000);
  expect(summary.byMethod).toEqual([{ method: 'CASH', direction: 'IN', amount: 300000 }]);
  expect(String(fetcher.mock.calls[2]?.[0])).toContain(
    '/cash-entries/summary?from=2026-09-25&to=2026-09-25&method=CASH&shiftId=sh1',
  );
  queryClient.clear();
});

import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { cashShiftAttention, cashShiftSchema, countedTotal, currentCashShiftSchema } from './cash-shift.schema';
import { cashShiftHistoryQueryOptions } from '../api/cash-shift-query';

const shift = {
  id: 'cs-1',
  businessDate: '2026-09-25',
  sequence: 1,
  modeAtOpen: 'DAILY',
  status: 'OPEN',
  openingCash: 2000000,
  cashIn: 1200000,
  cashOut: 0,
  entryCount: 1,
  expectedCash: 3200000,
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

describe('cash shift', () => {
  it('parses the current shift and tells when cash needs one', () => {
    const current = currentCashShiftSchema.parse({ mode: 'DAILY', businessDate: '2026-09-25', shift });
    expect(cashShiftAttention(current)).toBe('none');
    expect(cashShiftAttention({ ...current, shift: null })).toBe('open-required');
    expect(cashShiftAttention({ ...current, shift: { ...current.shift!, overdue: true } })).toBe('overdue');
    expect(cashShiftAttention({ ...current, mode: 'OFF', shift: null })).toBe('none');
  });

  it('totals a banknote count', () => {
    expect(countedTotal({ 500000: 2, 1000: 3 })).toBe(1003000);
  });

  it('parses a closed shift with its banknote count', () => {
    const closed = cashShiftSchema.parse({
      ...shift,
      status: 'CLOSED',
      countedCash: 3190000,
      variance: -10000,
      countedDenominations: { '500000': 6, '100000': 1, '50000': 1, '20000': 2 },
      closeMethod: 'MANUAL',
      handoverNote: 'Thiếu 10k',
      closedBy: { type: 'STAFF', id: 's-1' },
      closedAt: '2026-09-25T10:00:00Z',
    });
    expect(closed.variance).toBe(-10000);
    expect(cashShiftSchema.safeParse({ ...closed, closeMethod: 'DENOMINATIONS' }).success).toBe(false);
  });

  it('reads every page of the shift history in the given business-day range', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ items: [{ ...shift, id: 'a' }], page: 0, size: 100, hasNext: true }))
      .mockResolvedValueOnce(Response.json({ items: [{ ...shift, id: 'b' }], page: 1, size: 100, hasNext: false }));
    const queryClient = new QueryClient();
    const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
    const shifts = await queryClient.fetchQuery(cashShiftHistoryQueryOptions(client, 's', 'h', { from: '2026-09-01' }));
    expect(shifts.map((item) => item.id)).toEqual(['a', 'b']);
    expect(String(fetcher.mock.calls[1]?.[0])).toBe(
      'https://test.invalid/api/finance/accommodations/h/cash-shifts?from=2026-09-01&page=1&size=100',
    );
    queryClient.clear();
  });
});

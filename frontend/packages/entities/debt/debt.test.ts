import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  canEditDebtTotal,
  canSettleDebt,
  canVoidDebt,
  debtCollectionQueryOptions,
  debtSchema,
  debtSummaryQueryOptions,
  isDebtOpen,
  isDebtOverdue,
  settleDebtResultSchema,
} from '.';

const debt = (change: object = {}) => ({
  id: 'd1',
  code: 'CN-0001',
  kind: 'AP',
  supplierId: 'sup-1',
  bookingId: null,
  sourceType: null,
  sourceId: null,
  partyName: 'Nhà cung cấp A',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  total: 2000000,
  settled: 0,
  remaining: 2000000,
  dueDate: '2026-08-01',
  status: 'OPEN',
  agingBucket: '31-60',
  note: null,
  version: 0,
  createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z',
  ...change,
});

it('parses aging labels as the backend sends them and settlement results', () => {
  expect(debtSchema.parse(debt()).agingBucket).toBe('31-60');
  expect(
    debtSchema.parse(debt({ contactName: 'Chị Lan', contactPhone: '0905 123 456', contactEmail: 'a@b.vn' })),
  ).toMatchObject({
    contactName: 'Chị Lan',
    contactPhone: '0905 123 456',
    contactEmail: 'a@b.vn',
  });
  expect(debtSchema.safeParse({ ...debt(), contactPhone: undefined }).success).toBe(false);
  expect(debtSchema.safeParse(debt({ agingBucket: 'DAYS_31_60' })).success).toBe(false);
  // B94: a debt not yet due has its own bucket; the old 0–30 mix of current and overdue is gone.
  expect(debtSchema.parse(debt({ agingBucket: 'current' })).agingBucket).toBe('current');
  expect(debtSchema.safeParse(debt({ agingBucket: '0-30' })).success).toBe(false);
  const result = settleDebtResultSchema.parse({
    settlement: {
      id: 's1',
      debtId: 'd1',
      amount: 500000,
      method: 'BANK_TRANSFER',
      cashEntryId: 'c1',
      reference: 'UNC-1',
      note: null,
      createdBy: { type: 'OWNER', id: 'o' },
      createdAt: '2026-09-25T00:00:00Z',
    },
    debt: debt({ settled: 500000, remaining: 1500000, status: 'PARTIAL' }),
  });
  expect(result.debt.status).toBe('PARTIAL');
});

it('mirrors the backend debt rules for settle, void and total edits', () => {
  const open = debtSchema.parse(debt());
  const partial = debtSchema.parse(debt({ settled: 1, remaining: 1999999, status: 'PARTIAL' }));
  const sourced = debtSchema.parse(debt({ sourceType: 'INVENTORY_DOCUMENT', sourceId: 'doc' }));
  const settled = debtSchema.parse(debt({ settled: 2000000, remaining: 0, status: 'SETTLED' }));
  const voided = debtSchema.parse(debt({ remaining: 0, status: 'VOID' }));
  expect([open, partial, sourced, settled, voided].map(canSettleDebt)).toEqual([true, true, true, false, false]);
  expect([open, partial, sourced, settled, voided].map(canVoidDebt)).toEqual([true, false, false, false, false]);
  expect([open, partial, sourced, settled, voided].map(canEditDebtTotal)).toEqual([true, true, false, true, false]);
  expect([open, partial, sourced, settled, voided].map(isDebtOpen)).toEqual([true, true, true, false, false]);
});

it('marks an open debt overdue only once its due date is before the business date (R7-android-07)', () => {
  const due = (dueDate: string | null, status = 'OPEN') =>
    debtSchema.parse(debt({ dueDate, status, ...(status === 'SETTLED' ? { settled: 2000000, remaining: 0 } : {}) }));
  expect(isDebtOverdue(due('2026-10-05'), '2026-10-06')).toBe(true);
  expect(isDebtOverdue(due('2026-10-05', 'PARTIAL'), '2026-10-06')).toBe(true);
  expect(isDebtOverdue(due('2026-10-06'), '2026-10-06')).toBe(false);
  expect(isDebtOverdue(due(null), '2026-10-06')).toBe(false);
  expect(isDebtOverdue(due('2026-09-01', 'SETTLED'), '2026-10-06')).toBe(false);
});

it('reads debts by kind and the aging summary', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ items: [debt()], page: 0, size: 100, hasNext: false }))
    .mockResolvedValueOnce(
      Response.json({
        asOf: '2026-09-25',
        items: [
          { kind: 'AR', totalRemaining: 0, buckets: { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 } },
          {
            kind: 'AP',
            totalRemaining: 2000000,
            buckets: { current: 0, '1-30': 0, '31-60': 2000000, '61-90': 0, '90+': 0 },
          },
        ],
      }),
    );
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  const d = { client, sessionScope: 's', accommodationId: 'h' };
  expect(await queryClient.fetchQuery(debtCollectionQueryOptions(d, { kind: 'AP' }))).toHaveLength(1);
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    'https://test.invalid/api/finance/accommodations/h/debts?kind=AP&page=0&size=100',
  );
  const summary = await queryClient.fetchQuery(debtSummaryQueryOptions(d));
  expect(summary.items[1]?.buckets['31-60']).toBe(2000000);
  queryClient.clear();
});

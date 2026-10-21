import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { debtKeys } from '@repo/entities/debt';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { settleDebtMutationOptions } from '.';

const debt = {
  id: 'd/1',
  code: 'CN-0001',
  kind: 'AP',
  supplierId: 'sup',
  bookingId: null,
  sourceType: 'INVENTORY_DOCUMENT',
  sourceId: 'doc',
  partyName: 'NCC A',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  total: 2000000,
  settled: 500000,
  remaining: 1500000,
  dueDate: null,
  status: 'PARTIAL',
  agingBucket: 'current',
  note: null,
  version: 2,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
};
const settlement = {
  id: 'st',
  debtId: 'd/1',
  amount: 500000,
  method: 'BANK_TRANSFER',
  cashEntryId: 'c',
  reference: 'UNC-1',
  note: null,
  createdBy: { type: 'OWNER', id: 'o' },
  createdAt: '2026-09-25T00:00:00Z',
};

it('settles with an Idempotency-Key and refreshes debts, the cash book and shifts', async () => {
  const queryClient = new QueryClient();
  for (const key of [debtKeys.list('s', 'h'), cashBookKeys.summary('s', 'h'), cashShiftKeys.list('s', 'h')])
    queryClient.setQueryData(key, []);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ settlement, debt }, { status: 201 }));
  const options = settleDebtMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const run = (input: Parameters<NonNullable<typeof options.mutationFn>>[0]) =>
    queryClient.getMutationCache().build(queryClient, options).execute(input);
  await expect(run({ id: 'd/1', idempotencyKey: 'k', amount: 0, method: 'CASH' })).rejects.toThrow();
  await expect(run({ id: 'd/1', idempotencyKey: '', amount: 1, method: 'CASH' })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  const result = await run({
    id: 'd/1',
    idempotencyKey: 'k-2',
    amount: 500000,
    method: 'BANK_TRANSFER',
    reference: 'UNC-1',
    note: '',
  });
  expect(result.debt.remaining).toBe(1500000);
  const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('https://test.invalid/api/finance/accommodations/h/debts/d%2F1/settlements');
  expect(new Headers(init.headers).get('idempotency-key')).toBe('k-2');
  expect(JSON.parse(String(init.body))).toEqual({ amount: 500000, method: 'BANK_TRANSFER', reference: 'UNC-1' });
  for (const key of [debtKeys.list('s', 'h'), cashBookKeys.summary('s', 'h'), cashShiftKeys.list('s', 'h')])
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  queryClient.clear();
});

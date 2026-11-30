import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { cashBookKeys } from '@repo/entities/cash-book';
import { voidCashEntryMutationOptions } from '.';

const entry = (id: string, change: object = {}) => ({
  id,
  shiftId: null,
  businessDate: '2026-09-25',
  direction: 'IN',
  group: 'OTHER_IN',
  amount: 1000,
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
  createdBy: { type: 'OWNER', id: 'o' },
  createdAt: '2026-09-25T02:00:00Z',
  ...change,
});

it('voids with a trimmed reason and refreshes the cash book; a blank reason is refused', async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(cashBookKeys.summary('s', 'h'), {});
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      voided: entry('c1', { status: 'VOID', voidReason: 'Nhập sai', voidedAt: '2026-09-25T03:00:00Z' }),
      reversal: entry('c2', {
        direction: 'OUT',
        group: 'OTHER_OUT',
        refType: 'CASH_ENTRY_VOID',
        refId: 'c1',
        voidOfId: 'c1',
      }),
    }),
  );
  const options = voidCashEntryMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const run = (input: { id: string; reason: string }) =>
    queryClient.getMutationCache().build(queryClient, options).execute(input);
  await expect(run({ id: 'c1', reason: '  ' })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  const result = await run({ id: 'c1', reason: ' Nhập sai ' });
  expect(result.reversal.voidOfId).toBe('c1');
  const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('https://test.invalid/api/finance/accommodations/h/cash-entries/c1/void');
  expect(JSON.parse(String(init.body))).toEqual({ reason: 'Nhập sai' });
  expect(queryClient.getQueryState(cashBookKeys.summary('s', 'h'))?.isInvalidated).toBe(true);
  queryClient.clear();
});

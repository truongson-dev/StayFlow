import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { recordCashEntryMutationOptions } from '.';

const entry = {
  id: 'c1',
  shiftId: null,
  businessDate: '2026-09-25',
  direction: 'OUT',
  group: 'UTILITY',
  amount: 350000,
  method: 'CASH',
  refType: null,
  refId: null,
  originReservationId: 'room-1',
  note: 'Tiền điện',
  status: 'POSTED',
  voidReason: null,
  voidedAt: null,
  voidedBy: null,
  voidOfId: null,
  createdBy: { type: 'OWNER', id: 'o' },
  createdAt: '2026-09-25T02:00:00Z',
};

function setup(scope = 's') {
  const queryClient = new QueryClient();
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(entry, { status: 201 }));
  const options = recordCashEntryMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => scope,
    accommodationId: 'h/1',
  });
  const run = (input: Parameters<NonNullable<typeof options.mutationFn>>[0]) =>
    queryClient.getMutationCache().build(queryClient, options).execute(input);
  return { queryClient, fetcher, run };
}

it('posts a manual line with its Idempotency-Key and refreshes the cash book and shifts', async () => {
  const { queryClient, fetcher, run } = setup();
  queryClient.setQueryData(cashBookKeys.entries('s', 'h/1'), []);
  queryClient.setQueryData(cashShiftKeys.list('s', 'h/1'), []);
  queryClient.setQueryData(cashBookKeys.entries('other', 'h/1'), []);
  await run({
    direction: 'OUT',
    group: 'UTILITY',
    amount: 350000,
    method: 'CASH',
    note: ' Tiền điện ',
    idempotencyKey: 'k-1',
  });
  const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('https://test.invalid/api/finance/accommodations/h%2F1/cash-entries');
  expect(init.method).toBe('POST');
  expect(new Headers(init.headers).get('idempotency-key')).toBe('k-1');
  expect(JSON.parse(String(init.body))).toEqual({
    direction: 'OUT',
    group: 'UTILITY',
    amount: 350000,
    method: 'CASH',
    note: 'Tiền điện',
  });
  expect(queryClient.getQueryState(cashBookKeys.entries('s', 'h/1'))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(cashShiftKeys.list('s', 'h/1'))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(cashBookKeys.entries('other', 'h/1'))?.isInvalidated).toBe(false);
  queryClient.clear();
});

it('refuses an owned group, a group of the other direction, a zero amount, a missing key or a stale session before sending', async () => {
  const { fetcher, run } = setup();
  const base = { direction: 'IN', group: 'OTHER_IN', amount: 1, method: 'CASH', idempotencyKey: 'k' } as const;
  await expect(run({ ...base, group: 'SALARY' })).rejects.toThrow();
  await expect(run({ ...base, group: 'SERVICE' })).rejects.toThrow();
  await expect(run({ ...base, group: 'ROOM_PAYMENT' })).rejects.toThrow();
  await expect(run({ ...base, direction: 'OUT', group: 'SUPPLIER' })).rejects.toThrow();
  await expect(run({ ...base, direction: 'OUT', group: 'REFUND' })).rejects.toThrow();
  await expect(run({ ...base, amount: 0 })).rejects.toThrow();
  await expect(run({ ...base, idempotencyKey: ' ' })).rejects.toThrow();
  await expect(setup('other').run(base)).rejects.toThrow('Session changed');
  expect(fetcher).not.toHaveBeenCalled();
});

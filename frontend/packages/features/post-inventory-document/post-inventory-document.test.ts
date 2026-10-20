import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { apiErrorCode, createHttpClient } from '@repo/shared/api';
import { inventoryKeys } from '@repo/entities/inventory';
import { debtKeys } from '@repo/entities/debt';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import {
  countsItemTwice,
  documentDraftSchema,
  postInventoryDocumentMutationOptions,
  type CreateDocumentInput,
  type InventoryDocumentAction,
} from '.';

const document = {
  id: 'd1',
  code: 'PN-0001',
  type: 'IN',
  status: 'POSTED',
  supplierId: 'sup',
  documentDate: '2026-09-25',
  payment: { mode: 'LATER', method: null, dueDate: null },
  total: 240000,
  note: null,
  voidReason: null,
  lines: [{ id: 'l', itemId: 'i1', qty: 24, unitCost: 10000, lineTotal: 240000 }],
  createdBy: { type: 'STAFF', id: 'k' },
  postedBy: { type: 'STAFF', id: 'k' },
  voidedBy: null,
  postedAt: '2026-09-25T01:00:00Z',
  voidedAt: null,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T01:00:00Z',
};

function setup() {
  const queryClient = new QueryClient();
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(document));
  const options = postInventoryDocumentMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const run = (action: InventoryDocumentAction) =>
    queryClient.getMutationCache().build(queryClient, options).execute(action);
  return { queryClient, fetcher, run };
}

it('creates, edits, posts and voids documents; posting and voiding refresh stock, payables and the cash book', async () => {
  const { queryClient, fetcher, run } = setup();
  const lines = [{ itemId: 'i1', qty: 24, unitCost: 10000 }];
  await run({
    kind: 'create',
    input: { type: 'IN', supplierId: 'sup', payment: { mode: 'LATER', dueDate: '2026-10-25' }, note: '', lines },
  });
  await run({
    kind: 'update',
    id: 'd1',
    type: 'IN',
    input: { supplierId: 'sup', payment: { mode: 'PAID', method: 'BANK_TRANSFER' }, note: '', lines },
  });
  queryClient.setQueryData(inventoryKeys.list('s', 'h', 'items'), []);
  queryClient.setQueryData(debtKeys.list('s', 'h'), []);
  queryClient.setQueryData(cashBookKeys.scope('s', 'h'), []);
  queryClient.setQueryData(cashShiftKeys.all('s', 'h'), []);
  const stale = () =>
    [
      inventoryKeys.list('s', 'h', 'items'),
      debtKeys.list('s', 'h'),
      cashBookKeys.scope('s', 'h'),
      cashShiftKeys.all('s', 'h'),
    ].map((key) => queryClient.getQueryState(key)?.isInvalidated);
  expect(stale()).toEqual([false, false, false, false]);
  await run({ kind: 'post', id: 'd1' });
  expect(stale()).toEqual([true, true, true, true]);
  queryClient.setQueryData(cashBookKeys.scope('s', 'h'), []);
  queryClient.setQueryData(cashShiftKeys.all('s', 'h'), []);
  await run({ kind: 'void', id: 'd1', reason: ' Nhập nhầm ' });
  expect(stale().slice(2)).toEqual([true, true]);
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(
    calls.map(([url, init]) => [
      url.replace('https://test.invalid/api/inventory/accommodations/h', ''),
      init.method,
      init.body && JSON.parse(String(init.body)),
    ]),
  ).toEqual([
    ['/documents', 'POST', { type: 'IN', supplierId: 'sup', payment: { mode: 'LATER', dueDate: '2026-10-25' }, lines }],
    [
      '/documents/d1',
      'PATCH',
      { supplierId: 'sup', payment: { mode: 'PAID', method: 'BANK_TRANSFER' }, note: null, lines },
    ],
    ['/documents/d1/post', 'POST', undefined],
    ['/documents/d1/void', 'POST', { reason: 'Nhập nhầm' }],
  ]);
  queryClient.clear();
});

it('refuses documents the backend would refuse, before sending', async () => {
  const { fetcher, run } = setup();
  const line = (qty: number) => [{ itemId: 'i1', qty }];
  const inputs: CreateDocumentInput[] = [
    { type: 'IN', lines: line(0) },
    { type: 'OUT', lines: line(-1) },
    { type: 'ADJUST', lines: line(0) },
    { type: 'STOCKTAKE', lines: [...line(1), ...line(2)] },
    // Only a receipt is paid for.
    { type: 'OUT', payment: { mode: 'PAID', method: 'CASH' }, lines: [{ itemId: 'i1', qty: 1, unitCost: 5 }] },
    { type: 'IN', lines: [] },
    // A payment needs a total above 0; a missing cost counts 0.
    { type: 'IN', payment: { mode: 'PAID', method: 'CASH' }, lines: line(1) },
    { type: 'IN', supplierId: 'sup', payment: { mode: 'LATER' }, lines: [{ itemId: 'i1', qty: 3, unitCost: 0 }] },
    // Paid later is owed to a supplier.
    { type: 'IN', payment: { mode: 'LATER' }, lines: [{ itemId: 'i1', qty: 1, unitCost: 5 }] },
    // A due date is a calendar date.
    {
      type: 'IN',
      supplierId: 'sup',
      payment: { mode: 'LATER', dueDate: '25/10' },
      lines: [{ itemId: 'i1', qty: 1, unitCost: 5 }],
    },
  ];
  for (const input of inputs) await expect(run({ kind: 'create', input })).rejects.toThrow();
  await expect(run({ kind: 'update', id: 'd', type: 'ADJUST', input: { lines: line(0) } })).rejects.toThrow();
  await expect(
    run({
      kind: 'update',
      id: 'd',
      type: 'IN',
      input: { supplierId: 'sup', payment: { mode: 'LATER' }, lines: line(2) },
    }),
  ).rejects.toThrow();
  await expect(run({ kind: 'void', id: 'd', reason: '' })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it('exposes the document rules a draft form gates on', () => {
  expect(countsItemTwice('STOCKTAKE', [{ itemId: 'i' }, { itemId: 'i' }])).toBe(true);
  expect(countsItemTwice('IN', [{ itemId: 'i' }, { itemId: 'i' }])).toBe(false);
  const draft = { supplierId: 'sup', payment: { mode: 'LATER' as const, dueDate: '2026-10-25' }, note: null };
  const accepts = (type: 'IN' | 'OUT', value: object) => documentDraftSchema(type).safeParse(value).success;
  expect(accepts('IN', { ...draft, lines: [{ itemId: 'i', qty: 2, unitCost: 500 }] })).toBe(true);
  expect(accepts('IN', { ...draft, lines: [{ itemId: 'i', qty: 2, unitCost: 0 }] })).toBe(false);
  expect(accepts('IN', { ...draft, supplierId: null, lines: [{ itemId: 'i', qty: 2, unitCost: 500 }] })).toBe(false);
  expect(
    accepts('IN', { ...draft, payment: null, supplierId: null, lines: [{ itemId: 'i', qty: 2, unitCost: 0 }] }),
  ).toBe(true);
  expect(accepts('OUT', { ...draft, lines: [{ itemId: 'i', qty: 2, unitCost: 500 }] })).toBe(false);
  expect(accepts('IN', { ...draft, lines: [] })).toBe(false);
});

it('only sends a stocktake recount acknowledgement when explicitly requested', async () => {
  const { fetcher, run, queryClient } = setup();
  const lines = [{ itemId: 'i1', qty: 8, unitCost: 10000 }];
  await run({ kind: 'update', id: 'd1', type: 'STOCKTAKE', input: { lines, note: 'Correct note' } });
  await run({ kind: 'update', id: 'd1', type: 'STOCKTAKE', input: { lines, recounted: true } });
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(JSON.parse(String(calls[0]![1].body))).not.toHaveProperty('recounted');
  expect(JSON.parse(String(calls[1]![1].body))).toMatchObject({ recounted: true, lines });
  queryClient.clear();
});

it('preserves the stocktake conflict code for the explicit recount recovery', async () => {
  const queryClient = new QueryClient();
  const options = postInventoryDocumentMutationOptions({
    client: createHttpClient({
      baseUrl: 'https://test.invalid',
      fetcher: async () =>
        Response.json(
          {
            code: 'INVENTORY_STOCKTAKE_STALE',
            message: 'Stock changed',
            params: { itemId: 'i1', affectedItemCount: 1 },
          },
          { status: 409 },
        ),
    }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  try {
    await queryClient.getMutationCache().build(queryClient, options).execute({ kind: 'post', id: 'd1' });
    throw new Error('Expected stocktake conflict');
  } catch (error) {
    expect(apiErrorCode(error)).toBe('INVENTORY_STOCKTAKE_STALE');
  } finally {
    queryClient.clear();
  }
});

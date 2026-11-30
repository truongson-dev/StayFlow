import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { createContactInput, debtContactDraft, debtKeys, noDebtContact } from '@repo/entities/debt';
import { inventoryKeys } from '@repo/entities/inventory';
import { manageDebtMutationOptions, updateContactInput, type DebtAction } from '.';

const debt = {
  id: 'd1',
  code: 'CN-0001',
  kind: 'AR',
  supplierId: null,
  bookingId: null,
  sourceType: null,
  sourceId: null,
  partyName: 'Công ty B',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  total: 500000,
  settled: 0,
  remaining: 500000,
  dueDate: null,
  status: 'OPEN',
  agingBucket: 'current',
  note: null,
  version: 1,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
};

function setup() {
  const queryClient = new QueryClient();
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(debt));
  const options = manageDebtMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const run = (action: DebtAction) => queryClient.getMutationCache().build(queryClient, options).execute(action);
  return { queryClient, fetcher, run };
}

it.each([
  [
    {
      kind: 'create',
      idempotencyKey: 'debt-intent',
      input: { kind: 'AR', partyName: ' Công ty B ', total: 500000, note: '' },
    },
    '',
    'POST',
    { kind: 'AR', partyName: 'Công ty B', total: 500000 },
  ],
  [
    { kind: 'update', id: 'd1', input: { version: 1, dueDate: null, note: 'Hẹn cuối tháng' } },
    '/d1',
    'PATCH',
    { version: 1, dueDate: null, note: 'Hẹn cuối tháng' },
  ],
  [
    {
      kind: 'create',
      idempotencyKey: 'debt-intent',
      input: {
        kind: 'AR',
        partyName: 'Công ty B',
        total: 500000,
        contactName: ' Chị Lan ',
        contactPhone: ' 0905 123 456 ',
        contactEmail: ' ketoan@abc.vn ',
      },
    },
    '',
    'POST',
    {
      kind: 'AR',
      partyName: 'Công ty B',
      total: 500000,
      contactName: 'Chị Lan',
      contactPhone: '0905 123 456',
      contactEmail: 'ketoan@abc.vn',
    },
  ],
  [
    { kind: 'update', id: 'd1', input: { version: 1, contactName: null, contactPhone: ' 0911 000 111 ' } },
    '/d1',
    'PATCH',
    { version: 1, contactName: null, contactPhone: '0911 000 111' },
  ],
  [{ kind: 'void', id: 'd1', version: 1 }, '/d1/void', 'POST', { version: 1 }],
] as const)('sends %j and refreshes debts and supplier balances', async (action, suffix, method, body) => {
  const { queryClient, fetcher, run } = setup();
  queryClient.setQueryData(debtKeys.summary('s', 'h'), {});
  queryClient.setQueryData(inventoryKeys.list('s', 'h', 'suppliers'), []);
  await run(action as DebtAction);
  const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(url).toBe(`https://test.invalid/api/finance/accommodations/h/debts${suffix}`);
  expect(init.method).toBe(method);
  expect(JSON.parse(String(init.body))).toEqual(body);
  expect(queryClient.getQueryState(debtKeys.summary('s', 'h'))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(inventoryKeys.list('s', 'h', 'suppliers'))?.isInvalidated).toBe(true);
  queryClient.clear();
});

it('refuses a receivable with a supplier, a blank party or a zero total before sending', async () => {
  const { fetcher, run } = setup();
  await expect(
    run({
      kind: 'create',
      idempotencyKey: 'debt-intent',
      input: { kind: 'AR', partyName: 'A', supplierId: 's', total: 1 },
    }),
  ).rejects.toThrow();
  await expect(
    run({ kind: 'create', idempotencyKey: 'debt-intent', input: { kind: 'AP', partyName: ' ', total: 1 } }),
  ).rejects.toThrow();
  await expect(run({ kind: 'update', id: 'd', input: { version: 0, total: 0 } })).rejects.toThrow();
  await expect(
    run({ kind: 'create', idempotencyKey: 'k', input: { kind: 'AR', partyName: 'A', total: 1, contactEmail: 'x' } }),
  ).rejects.toThrow();
  await expect(run({ kind: 'update', id: 'd', input: { version: 0, contactPhone: '9'.repeat(41) } })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it('shapes the contact draft for a create (typed parts only) and an update (blank clears)', () => {
  const draft = { contactName: ' Chị Lan ', contactPhone: '  ', contactEmail: 'ketoan@abc.vn' };
  expect(createContactInput(draft)).toEqual({ contactName: ' Chị Lan ', contactEmail: 'ketoan@abc.vn' });
  expect(createContactInput(noDebtContact)).toEqual({});
  expect(updateContactInput(draft)).toEqual({
    contactName: 'Chị Lan',
    contactPhone: null,
    contactEmail: 'ketoan@abc.vn',
  });
  expect(updateContactInput(noDebtContact)).toEqual({ contactName: null, contactPhone: null, contactEmail: null });
  expect(debtContactDraft({ contactName: 'A', contactPhone: null, contactEmail: null })).toEqual({
    contactName: 'A',
    contactPhone: '',
    contactEmail: '',
  });
});

it('reuses an intent after a lost response and accepts a new key for changed input', async () => {
  const { queryClient, fetcher, run } = setup();
  fetcher.mockRejectedValueOnce(new TypeError('Network response lost'));
  const action: DebtAction = {
    kind: 'create',
    idempotencyKey: 'intent-one',
    input: { kind: 'AR', partyName: 'A', total: 100 },
  };
  await expect(run(action)).rejects.toThrow();
  await run(action);
  await run({ ...action, idempotencyKey: 'intent-two', input: { ...action.input, total: 200 } });
  expect(fetcher.mock.calls.map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'))).toEqual([
    'intent-one',
    'intent-one',
    'intent-two',
  ]);
  expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).not.toHaveProperty('idempotencyKey');
  queryClient.clear();
});

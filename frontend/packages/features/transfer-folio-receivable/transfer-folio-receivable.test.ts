import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import { bookingKeys } from '@repo/entities/booking';
import { debtKeys } from '@repo/entities/debt';
import { folioKeys } from '@repo/entities/folio';
import { transferFolioReceivableMutationOptions } from './index';

const payment = {
  id: 'p-1',
  folioId: 'f-1',
  kind: 'PAYMENT',
  method: 'DIRECT_BILL',
  amount: 700000,
  reference: null,
  note: 'Công ty ABC',
  cashEntryId: null,
  cashShiftId: null,
  debtId: 'd-1',
  receivedBy: { type: 'STAFF', id: 's-1' },
  paidAt: '2026-10-04T08:00:00Z',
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

describe('transfer folio receivable', () => {
  it('sends the contact it was given and refuses one the debt would refuse', async () => {
    const { cache, requests, deps } = harness({ payment, balance: 0, idempotent: false });
    await new MutationObserver(cache, transferFolioReceivableMutationOptions(deps)).mutate({
      folioId: 'f-1',
      idempotencyKey: 'key-1',
      amount: 700000,
      partyName: 'Cty ABC',
      contactName: ' Chị Lan ',
      contactPhone: '0901',
      contactEmail: 'lan@abc.vn',
    });
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      amount: 700000,
      partyName: 'Cty ABC',
      contactName: 'Chị Lan',
      contactPhone: '0901',
      contactEmail: 'lan@abc.vn',
    });
    await expect(
      new MutationObserver(cache, transferFolioReceivableMutationOptions(deps)).mutate({
        folioId: 'f-1',
        idempotencyKey: 'key-2',
        amount: 700000,
        partyName: 'Cty ABC',
        contactEmail: 'not-an-email',
      }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(1);
  });

  it('settles the balance on account and refreshes folio, booking, checkout and debts', async () => {
    const { cache, requests, deps } = harness({ payment, balance: 0, idempotent: false });
    const keys = [
      folioKeys.detail('s', 'acc-1', 'b-1'),
      bookingKeys.detail('s', 'acc-1', 'b-1'),
      bookingKeys.checkout('s', 'acc-1', 'b-1'),
      debtKeys.list('s', 'acc-1'),
    ];
    for (const key of keys) cache.setQueryData(key, {});
    const record = await new MutationObserver(cache, transferFolioReceivableMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      idempotencyKey: 'key-1',
      amount: 700000,
      partyName: ' Công ty ABC ',
    });
    expect(record.payment.debtId).toBe('d-1');
    expect(record.payment.cashEntryId).toBeNull();
    expect(requests[0]?.url).toBe(
      'https://api.test/api/billing/accommodations/acc-1/bookings/b-1/receivable-transfers',
    );
    expect(new Headers(requests[0]?.init?.headers).get('idempotency-key')).toBe('key-1');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ amount: 700000, partyName: 'Công ty ABC' });
    for (const key of keys) expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it('keeps a changed balance as a typed failure and refuses a blank debtor before sending', async () => {
    const { cache, requests, deps } = harness(
      { code: 'BILLING_TRANSFER_BALANCE_CHANGED', message: 'balance changed', params: { balance: 900000 } },
      409,
    );
    const observer = new MutationObserver(cache, transferFolioReceivableMutationOptions(deps));
    const failure = await observer
      .mutate({ bookingId: 'b-1', idempotencyKey: 'key-2', amount: 700000, partyName: 'Agoda' })
      .catch((error: unknown) => error);
    expect((failure as ApiRequestError).error).toMatchObject({
      code: 'BILLING_TRANSFER_BALANCE_CHANGED',
      params: { balance: 900000 },
    });
    await expect(
      observer.mutate({ bookingId: 'b-1', idempotencyKey: 'key-3', amount: 700000, partyName: '  ' }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(1);
  });
});

it('transfers a native room balance without inventing a Booking or sending a target in the financial body', async () => {
  const { cache, requests, deps } = harness({ payment, balance: 0, idempotent: false });
  await new MutationObserver(cache, transferFolioReceivableMutationOptions(deps)).mutate({
    folioId: 'f-1',
    reservationId: 'r-1',
    idempotencyKey: 'native-transfer',
    amount: 700000,
    partyName: ' Company ',
  });
  expect(requests[0]?.url).toBe(
    'https://api.test/api/billing/accommodations/acc-1/folios/f-1/receivable-transfers?reservationId=r-1',
  );
  expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ amount: 700000, partyName: 'Company' });
  expect(new Headers(requests[0]?.init?.headers).get('Idempotency-Key')).toBe('native-transfer');
});

it('rejects ambiguous receivable targets before HTTP', async () => {
  const { cache, requests, deps } = harness({});
  await expect(
    new MutationObserver(cache, transferFolioReceivableMutationOptions(deps)).mutate({
      bookingId: 'b',
      folioId: 'f',
      idempotencyKey: 'invalid',
      amount: 1,
      partyName: 'Company',
    } as never),
  ).rejects.toThrow();
  expect(requests).toHaveLength(0);
});

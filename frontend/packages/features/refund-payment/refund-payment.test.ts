import { describe, expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { folioKeys } from '@repo/entities/folio';
import { refundPaymentMutationOptions } from './index';

const payment = {
  id: 'p-1',
  folioId: 'f-1',
  kind: 'PAYMENT',
  method: 'CASH',
  amount: 500000,
  reference: null,
  note: null,
  cashEntryId: 'ce-1',
  cashShiftId: 'cs-1',
  debtId: null,
  receivedBy: { type: 'STAFF', id: 's-1' },
  paidAt: '2026-09-25T08:00:00Z',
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

describe('refund payment', () => {
  it('posts the refund with its reason and Idempotency-Key', async () => {
    const { cache, requests, deps } = harness({
      payment: { ...payment, kind: 'REFUND' },
      balance: 0,
      idempotent: true,
    });
    const folio = folioKeys.detail('s', 'acc-1', 'b-1');
    cache.setQueryData(folio, {});
    const record = await new MutationObserver(cache, refundPaymentMutationOptions(deps)).mutate({
      bookingId: 'b-1',
      idempotencyKey: 'refund-1',
      amount: 200000,
      method: 'BANK_TRANSFER',
      reason: 'Trả thừa',
    });
    expect(record.idempotent).toBe(true);
    expect(requests[0]?.url).toBe('https://api.test/api/billing/accommodations/acc-1/bookings/b-1/refunds');
    expect(new Headers(requests[0]?.init?.headers).get('idempotency-key')).toBe('refund-1');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
      amount: 200000,
      method: 'BANK_TRANSFER',
      reason: 'Trả thừa',
    });
    expect(cache.getQueryState(folio)?.isInvalidated).toBe(true);
  });

  it('rejects a refund without a reason before any request', async () => {
    const { cache, requests, deps } = harness({});
    await expect(
      new MutationObserver(cache, refundPaymentMutationOptions(deps)).mutate({
        bookingId: 'b-1',
        idempotencyKey: 'refund-2',
        amount: 1,
        method: 'CASH',
        reason: ' ',
      }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
});

it('posts an explicit settled receivable source and keeps provenance in the response', async () => {
  const { cache, requests, deps } = harness({
    payment: { ...payment, kind: 'REFUND', sourcePaymentId: 'ota-payment' },
    balance: 0,
    idempotent: false,
  });
  const result = await new MutationObserver(cache, refundPaymentMutationOptions(deps)).mutate({
    bookingId: 'b-1',
    idempotencyKey: 'settled-refund',
    amount: 200000,
    method: 'BANK_TRANSFER',
    reason: 'Cancellation',
    sourcePaymentId: 'ota-payment',
  });
  expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
    amount: 200000,
    method: 'BANK_TRANSFER',
    reason: 'Cancellation',
    sourcePaymentId: 'ota-payment',
  });
  expect(result.payment.sourcePaymentId).toBe('ota-payment');
});

it.each(['CARD', 'EWALLET', 'OTA_COLLECT', 'DIRECT_BILL'] as const)(
  'rejects %s for a settled source before HTTP',
  async (method) => {
    const { cache, requests, deps } = harness({});
    await expect(
      new MutationObserver(cache, refundPaymentMutationOptions(deps)).mutate({
        bookingId: 'b-1',
        idempotencyKey: 'settled-refund',
        amount: 1,
        method,
        reason: 'Cancellation',
        sourcePaymentId: 'ota-payment',
      }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  },
);

it('routes native settled receivable refunds by Folio and stay, keeping source provenance only in the body', async () => {
  const { cache, requests, deps } = harness({
    payment: { ...payment, kind: 'REFUND', sourcePaymentId: 'original' },
    balance: 0,
    idempotent: true,
  });
  const result = await new MutationObserver(cache, refundPaymentMutationOptions(deps)).mutate({
    folioId: 'f-1',
    reservationId: 'r-1',
    idempotencyKey: 'native-refund',
    amount: 100,
    method: 'BANK_TRANSFER',
    reason: 'Return excess',
    sourcePaymentId: 'original',
  });
  expect(requests[0]?.url).toBe(
    'https://api.test/api/billing/accommodations/acc-1/folios/f-1/refunds?reservationId=r-1',
  );
  expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({
    amount: 100,
    method: 'BANK_TRANSFER',
    reason: 'Return excess',
    sourcePaymentId: 'original',
  });
  expect(result.payment.sourcePaymentId).toBe('original');
});

it('rejects mixed Booking and Folio refund selectors before sending money', async () => {
  const { cache, requests, deps } = harness({});
  await expect(
    new MutationObserver(cache, refundPaymentMutationOptions(deps)).mutate({
      bookingId: 'b',
      folioId: 'f',
      idempotencyKey: 'invalid',
      amount: 1,
      method: 'CARD',
      reason: 'Return excess',
    } as never),
  ).rejects.toThrow();
  expect(requests).toHaveLength(0);
});

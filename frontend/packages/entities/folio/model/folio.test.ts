import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  amountToCollect,
  chargeBookingRoomId,
  chargesBeyondRoom,
  chargesVat,
  creditableAmount,
  folioBreakdown,
  folioSchema,
  isOnAccount,
  maxAdjustmentReduction,
  moneyMethods,
  paymentMethods,
  paymentRecordSchema,
  paymentSchema,
  refundableAmount,
  settledReceivableRefundMaximum,
  settledReceivableRefundOptions,
  transfersBalance,
  type Folio,
} from './folio.schema';
import { receivablePartiesSchema } from './receivable-party.schema';
import {
  bookingFoliosQueryOptions,
  folioKeys,
  folioQueryOptions,
  receivablePartiesQueryOptions,
  reservationFolioQueryOptions,
  stayFoliosQueryOptions,
} from '../api/folio-query';

const payment = {
  id: 'p-1',
  folioId: 'f-1',
  kind: 'PAYMENT',
  method: 'CASH',
  amount: 1200000,
  reference: null,
  note: null,
  cashEntryId: 'ce-1',
  cashShiftId: 'cs-1',
  debtId: null,
  receivedBy: { type: 'STAFF', id: 's-1' },
  paidAt: '2026-09-25T08:00:00Z',
};
const folio = {
  id: 'f-1',
  bookingId: 'b-1',
  status: 'OPEN',
  closedAt: null,
  subtotal: 1000000,
  vat: 80000,
  total: 1080000,
  paid: 1200000,
  balance: -120000,
  charges: [
    {
      id: 'c-1',
      type: 'ROOM',
      description: 'Room 101',
      quantity: 2,
      unitAmount: 500000,
      amount: 1000000,
      vatPercent: 8,
      vatAmount: 80000,
      refType: 'BOOKING_ROOM',
      refId: 'br-1',
      originReservationId: 'room-1',
      createdBy: null,
      createdAt: '2026-09-24T03:00:00Z',
      updatedAt: '2026-09-24T03:00:00Z',
    },
  ],
  payments: [payment],
  transfers: [],
  createdAt: '2026-09-24T03:00:00Z',
  updatedAt: '2026-09-25T08:00:00Z',
};

describe('folio', () => {
  it('deducts collected pending service cash from collection without creating a refundable overpayment', () => {
    const pending = folioSchema.parse({
      ...folio,
      total: 550000,
      paid: 0,
      payments: [],
      balance: 550000,
      pendingCashAmount: 50000,
    });
    expect(amountToCollect(pending)).toBe(500000);
    const roomPaid = { ...pending, paid: 500000, balance: 50000 };
    expect(amountToCollect(roomPaid)).toBe(0);
    expect(refundableAmount(roomPaid)).toBe(0);
    const received = { ...roomPaid, paid: 550000, balance: 0, pendingCashAmount: 0 };
    expect(amountToCollect(received)).toBe(0);
    expect(refundableAmount(received)).toBe(0);
    expect(amountToCollect({ balance: 100000 })).toBe(100000);
    expect(amountToCollect({ balance: 10000, pendingCashAmount: 50000 })).toBe(0);
    const overpaid = { ...received, paid: 600000, balance: -50000 };
    expect(amountToCollect(overpaid)).toBe(0);
    expect(refundableAmount(overpaid)).toBe(50000);
  });

  it('parses the billing folio and payment record', () => {
    const parsed = folioSchema.parse(folio);
    expect(parsed.charges[0]?.type).toBe('ROOM');
    expect(chargesVat(parsed)).toBe(true);
    const untaxed = { ...folio.charges[0], vatPercent: null, vatAmount: 0 };
    expect(chargesVat(folioSchema.parse({ ...folio, charges: [untaxed, { ...untaxed, vatPercent: 0 }] }))).toBe(false);
    expect(refundableAmount(parsed)).toBe(120000);
    expect(refundableAmount({ id: 'f-1', transfers: [], balance: 5, paid: 0, payments: [] })).toBe(0);
    // A negative total is not money paid: only what the guest paid can go back.
    expect(refundableAmount({ id: 'f-1', transfers: [], balance: -300000, paid: 0, payments: [] })).toBe(0);
    expect(refundableAmount({ id: 'f-1', transfers: [], balance: -300000, paid: 100000, payments: [] })).toBe(100000);
    expect(paymentRecordSchema.parse({ payment, balance: -200000, idempotent: false }).payment.kind).toBe('PAYMENT');
  });

  it('keeps payments on account out of the money a refund can return', () => {
    const cash = paymentSchema.parse(payment);
    const ota = paymentSchema.parse({
      ...payment,
      id: 'p-2',
      method: 'OTA_COLLECT',
      cashEntryId: null,
      cashShiftId: null,
      debtId: 'd-1',
    });
    const credit = paymentSchema.parse({ ...ota, id: 'p-3', kind: 'REFUND', amount: 200000 });
    // 1,200,000 cash + 1,200,000 owed by the OTA against a 1,080,000 total: 1,320,000 overpaid.
    const overpaid = { id: 'f-1', transfers: [], balance: -1320000, paid: 2400000, payments: [cash, ota] };
    expect(refundableAmount(overpaid)).toBe(1200000);
    expect(creditableAmount(overpaid, 'OTA_COLLECT')).toBe(1200000);
    expect(creditableAmount(overpaid, 'DIRECT_BILL')).toBe(0);
    // A credit lowers what the receivable still holds and what reached the desk stays the same.
    const credited = { id: 'f-1', transfers: [], balance: -1120000, paid: 2200000, payments: [cash, ota, credit] };
    expect(creditableAmount(credited, 'OTA_COLLECT')).toBe(1000000);
    expect(refundableAmount(credited)).toBe(1120000);
    expect(paymentMethods).not.toContain('DIRECT_BILL');
    expect(moneyMethods).toEqual(['CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET']);
    expect(isOnAccount('DIRECT_BILL') && isOnAccount('OTA_COLLECT') && !isOnAccount('CASH')).toBe(true);
    expect(['CHECKED_IN', 'CANCELLED', 'NO_SHOW', 'CONFIRMED'].map(transfersBalance)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it('caps adjustments at the room amount net of earlier adjustments', () => {
    const line = (type: string, amount: number) => ({ ...folio.charges[0], id: `${type}-${amount}`, type, amount });
    const charges = [line('ROOM', 300000), line('DISCOUNT', -100000), line('SERVICE', 500000)];
    expect(maxAdjustmentReduction(folioSchema.parse({ ...folio, charges }))).toBe(200000);
    const adjusted = [...charges, line('ADJUSTMENT', -150000), line('ADJUSTMENT', 30000)];
    expect(maxAdjustmentReduction(folioSchema.parse({ ...folio, charges: adjusted }))).toBe(80000);
    expect(maxAdjustmentReduction(folioSchema.parse({ ...folio, charges: [line('ADJUSTMENT', -1)] }))).toBe(0);
  });

  it('leaves a past fee waiver out of the manual adjustment allowance', () => {
    const line = (type: string, amount: number, refType: string | null = null) => ({
      ...folio.charges[0],
      id: `${type}-${amount}`,
      type,
      amount,
      refType,
      refId: refType ? 'ref-1' : null,
      originReservationId: 'room-1',
    });
    const fees = [line('ROOM', 300000), line('CANCELLATION_FEE', 500000), line('ADJUSTMENT', -50000)];
    const waived = [...fees, line('ADJUSTMENT', -500000, 'FEE_WAIVER')];
    expect(maxAdjustmentReduction(folioSchema.parse({ ...folio, charges: waived }))).toBe(250000);
  });

  it('explains the subtotal by charge group, services and extras together, without empty groups', () => {
    const line = (type: string, amount: number) => ({ ...folio.charges[0], id: `${type}-${amount}`, type, amount });
    const charges = [
      line('SERVICE', 120000),
      line('ROOM', 1500000),
      line('EXTRA', 30000),
      line('DISCOUNT', -100000),
      line('SURCHARGE', 50000),
      line('ADJUSTMENT', -20000),
      line('ADJUSTMENT', 20000),
      line('ROOM', 500000),
    ];
    const breakdown = folioBreakdown(folioSchema.parse({ ...folio, charges }));
    expect(breakdown).toEqual([
      { group: 'ROOM', amount: 2000000 },
      { group: 'DISCOUNT', amount: -100000 },
      { group: 'SURCHARGE', amount: 50000 },
      { group: 'SERVICE', amount: 150000 },
    ]);
    // The groups add up to the subtotal: every line, before VAT.
    const subtotal = charges.reduce((sum, charge) => sum + charge.amount, 0);
    expect(breakdown.reduce((sum, { amount }) => sum + amount, 0)).toBe(subtotal);
    const fee = folioBreakdown(folioSchema.parse({ ...folio, charges: [line('CANCELLATION_FEE', 500000)] }));
    expect(fee).toEqual([{ group: 'CANCELLATION_FEE', amount: 500000 }]);
    expect(folioBreakdown({ charges: [] })).toEqual([]);
  });

  it('reads the folio of a booking', async () => {
    let url = '';
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (input) => {
        url = String(input);
        return Response.json(folio);
      },
    });
    await new QueryClient().fetchQuery(folioQueryOptions(client, 'scope', 'acc-1', 'b-1'));
    expect(url).toBe('https://api.example/api/billing/accommodations/acc-1/bookings/b-1/folio');
  });

  it('ties room nights and per-room surcharges to their booking room, not booking-wide lines', () => {
    expect(chargeBookingRoomId({ refType: 'BOOKING_ROOM', refId: 'br-1' })).toBe('br-1');
    expect(chargeBookingRoomId({ refType: 'EARLY_CHECK_IN', refId: 'br-2' })).toBe('br-2');
    expect(chargeBookingRoomId({ refType: 'ROOM_LATE_CHECK_OUT', refId: 'br-3' })).toBe('br-3');
    // CO-04: a room's own extra charge, numbered within the room.
    expect(chargeBookingRoomId({ refType: 'ROOM_CHECKOUT_EXTRA', refId: 'br-4:2' })).toBe('br-4');
    expect(chargeBookingRoomId({ refType: 'CHECKOUT_EXTRA', refId: 'b-1:1' })).toBeNull();
    expect(chargeBookingRoomId({ refType: 'LATE_CHECK_OUT', refId: 'b-1' })).toBeNull();
    expect(chargeBookingRoomId({ refType: 'SERVICE_ORDER', refId: 'o-1' })).toBeNull();
    expect(chargeBookingRoomId({ refType: null, refId: null })).toBeNull();
  });
});

const moved = (fields: {
  paymentId: string;
  method: string;
  fromFolioId: string;
  toFolioId: string;
  amount: number;
}) => ({
  id: `t-${fields.paymentId}`,
  createdAt: '2026-09-25T09:00:00Z',
  ...fields,
});

it('refunds no more than the money that reached this folio once a transfer took some of it away', () => {
  const left = { ...folio, paid: 1100000, balance: -20000 };
  const transfers = [
    moved({ paymentId: 'p-1', method: 'CASH', fromFolioId: 'f-1', toFolioId: 'f-2', amount: 100000 }),
  ] as Folio['transfers'];
  expect(refundableAmount({ ...left, payments: [payment] as Folio['payments'], transfers })).toBe(20000);
});

it('does not let money moved in on account count as cash a refund can return', () => {
  const account = {
    id: 'f-2',
    paid: 300000,
    balance: -300000,
    payments: [],
    transfers: [
      moved({ paymentId: 'p-9', method: 'DIRECT_BILL', fromFolioId: 'f-1', toFolioId: 'f-2', amount: 300000 }),
    ] as Folio['transfers'],
  };
  expect(refundableAmount(account)).toBe(0);
});

it('caps an explicit collected source and never falls back for a stale source ID', () => {
  const data = {
    balance: -500000,
    settledReceivableRefundSources: [
      {
        sourcePaymentId: 'ota',
        debtId: 'debt',
        partyName: 'OTA',
        method: 'OTA_COLLECT' as const,
        settledRefundable: 300000,
      },
    ],
  };
  expect(settledReceivableRefundMaximum(data, 'ota')).toBe(300000);
  expect(settledReceivableRefundMaximum({ ...data, balance: -100000 }, 'ota')).toBe(100000);
  expect(settledReceivableRefundMaximum(data, 'unknown')).toBe(0);
  expect(settledReceivableRefundMaximum({ ...data, balance: 1000 }, 'ota')).toBe(0);
});

it('does not consume ordinary cash capacity when a collected receivable was refunded', () => {
  const data = folioSchema.parse({
    ...folio,
    paid: 700000,
    balance: -700000,
    payments: [
      { ...payment, id: 'cash', amount: 200000 },
      { ...payment, id: 'ota', method: 'OTA_COLLECT', amount: 1000000, debtId: 'debt', cashEntryId: null },
      { ...payment, id: 'refund', kind: 'REFUND', amount: 500000, sourcePaymentId: 'ota', debtId: 'debt' },
    ],
  });
  expect(refundableAmount(data)).toBe(200000);
});

it('distinguishes two receipts for the same party and omits exhausted sources', () => {
  const source = { debtId: 'debt', partyName: 'Agoda', method: 'OTA_COLLECT' as const, settledRefundable: 100000 };
  const data = folioSchema.parse({
    ...folio,
    payments: [
      { ...payment, id: 'first', amount: 300000, paidAt: '2026-10-16T08:00:00Z' },
      { ...payment, id: 'second', amount: 700000, paidAt: '2026-10-16T09:00:00Z' },
    ],
    settledReceivableRefundSources: [
      { ...source, sourcePaymentId: 'first' },
      { ...source, sourcePaymentId: 'second' },
      { ...source, sourcePaymentId: 'exhausted', settledRefundable: 0 },
    ],
  });
  expect(
    settledReceivableRefundOptions(data).map(({ sourcePaymentId, originalAmount, paidAt }) => ({
      sourcePaymentId,
      originalAmount,
      paidAt,
    })),
  ).toEqual([
    { sourcePaymentId: 'first', originalAmount: 300000, paidAt: '2026-10-16T08:00:00Z' },
    { sourcePaymentId: 'second', originalAmount: 700000, paidAt: '2026-10-16T09:00:00Z' },
  ]);
});

describe('what a folio total holds', () => {
  const charges = (...types: string[]) => ({
    charges: types.map((type, index) => ({ id: `c${index}`, type, amount: 1000, voidedAt: null })),
  });
  const beyond = (...types: string[]) =>
    chargesBeyondRoom(charges(...types) as unknown as Parameters<typeof chargesBeyondRoom>[0]);

  it('is the room alone with nights and discounts, and more with anything else', () => {
    expect(beyond('ROOM')).toBe(false);
    expect(beyond('ROOM', 'DISCOUNT')).toBe(false);
    expect(beyond('ROOM', 'SERVICE')).toBe(true);
    expect(beyond('ROOM', 'SURCHARGE')).toBe(true);
  });
});

describe('folio queries', () => {
  const answer = { mode: 'SHARED_ALL', folios: [] };
  const paths: string[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) => {
      paths.push(new URL(String(url)).pathname);
      return Response.json(answer);
    },
  });
  const run = (options: { queryFn?: unknown }) =>
    (options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>)({
      signal: new AbortController().signal,
    });

  it('reads a booked stay through its booking and shares that cache with the booking screens', async () => {
    const stay = stayFoliosQueryOptions(client, 's', 'a', { id: 'r-1', bookingId: 'b-1' });
    expect(stay.queryKey).toEqual(bookingFoliosQueryOptions(client, 's', 'a', 'b-1').queryKey);
    await expect(run(stay)).resolves.toEqual(answer);
    expect(paths.at(-1)).toBe('/api/billing/accommodations/a/bookings/b-1/folios');
  });

  it('reads a stay without a booking on its own', async () => {
    const stay = stayFoliosQueryOptions(client, 's', 'a', { id: 'r-1', bookingId: null });
    expect(stay.queryKey).toEqual(reservationFolioQueryOptions(client, 's', 'a', 'r-1').queryKey);
    await expect(run(stay)).resolves.toEqual(answer);
    expect(paths.at(-1)).toBe('/api/billing/accommodations/a/reservations/r-1/folio');
  });

  it('keeps every folio read under one prefix, so one invalidation refreshes them all', () => {
    const all = folioKeys.all('s', 'a');
    for (const key of [
      folioKeys.detail('s', 'a', 'b-1'),
      folioKeys.booking('s', 'a', 'b-1'),
      folioKeys.reservation('s', 'a', 'r-1'),
      folioKeys.receivableParties('s', 'a', 'abc'),
    ])
      expect(key.slice(0, all.length)).toEqual(all);
  });

  it('finds known parties by name, one cache entry per trimmed search, with the amount only when granted', async () => {
    const urls: URL[] = [];
    const party = {
      name: 'Cty ABC',
      contactName: 'Chị Lan',
      contactPhone: null,
      contactEmail: null,
      remaining: 2000000,
    };
    const parties = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        urls.push(new URL(String(url)));
        return Response.json({ parties: [party, { ...party, name: 'Cty XYZ', remaining: null }] });
      },
    });
    const options = receivablePartiesQueryOptions(parties, 's', 'a b', ' cty ');
    expect(options.queryKey).toEqual(receivablePartiesQueryOptions(parties, 's', 'a b', 'cty').queryKey);
    await expect(run(options)).resolves.toEqual({
      parties: [party, { ...party, name: 'Cty XYZ', remaining: null }],
    });
    expect(urls[0]?.pathname).toBe('/api/billing/accommodations/a%20b/receivable-parties');
    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({ q: 'cty', size: '20' });
  });

  it('refuses a party answer that is not the contract', () => {
    expect(receivablePartiesSchema.safeParse({ parties: [{ name: 'Cty ABC' }] }).success).toBe(false);
  });
});

import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { serviceOrderKeys } from '@repo/entities/service-order';
import { inventoryKeys, type CatalogItem } from '@repo/entities/inventory';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { createServiceOrderMutationOptions, serviceOrderDraft, type CreateServiceOrderInput } from '.';

// Backend inventory ServiceOrderResponse of an order served at once on a booking folio.
const order = {
  id: 'o1',
  code: 'DV-0002',
  type: 'FNB',
  bookingId: 'b1',
  customerName: null,
  status: 'SERVED',
  total: 60000,
  guestTotal: 60000,
  paymentMethod: null,
  cashEntryId: null,
  note: null,
  items: [{ id: 'x', itemId: 'i', itemName: 'Cà phê', qty: 2, unitPrice: 30000, lineTotal: 60000 }],
  version: 0,
  createdBy: { type: 'STAFF', id: 's' },
  servedAt: '2026-09-25T01:00:00Z',
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-09-25T01:00:00Z',
  updatedAt: '2026-09-25T01:00:00Z',
};

function setup() {
  const queryClient = new QueryClient();
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(order, { status: 201 }));
  const options = createServiceOrderMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  });
  const run = (input: CreateServiceOrderInput) =>
    queryClient.getMutationCache().build(queryClient, options).execute(input);
  const calls = () =>
    (fetcher.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => ({
      url: url.replace('https://test.invalid', ''),
      method: init.method,
      key: new Headers(init.headers).get('idempotency-key'),
      body: JSON.parse(String(init.body)) as unknown,
    }));
  return { queryClient, fetcher, run, calls };
}

it('charges a native Reservation without requiring a Booking or a POS payment method and refreshes its Folio', async () => {
  const { queryClient, fetcher, run, calls } = setup();
  fetcher.mockImplementation(async () =>
    Response.json({ ...order, bookingId: null, reservationId: 'native-stay' }, { status: 201 }),
  );
  const key = folioKeys.reservation('s', 'h', 'native-stay');
  queryClient.setQueryData(key, {});
  const result = await run({
    charge: 'RESERVATION',
    reservationId: 'native-stay',
    type: 'FNB',
    serveNow: true,
    idempotencyKey: 'native-order',
    items: [{ itemId: 'i', qty: 2 }],
  });
  expect(result.bookingId).toBeNull();
  expect(result.reservationId).toBe('native-stay');
  expect(calls()[0]?.body).toEqual({
    reservationId: 'native-stay',
    type: 'FNB',
    serveNow: true,
    items: [{ itemId: 'i', qty: 2 }],
  });
  expect(calls()[0]?.key).toBe('native-order');
  expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  await expect(
    run({
      charge: 'RESERVATION',
      reservationId: 'native-stay',
      type: 'FNB',
      serveNow: true,
      idempotencyKey: 'invalid-pos',
      items: [{ itemId: 'i', qty: 1 }],
      paymentMethod: 'CASH',
    } as never),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('charges a booking at once with Idempotency-Key and refreshes orders, stock, folio and booking', async () => {
  const { queryClient, run, calls } = setup();
  const keys = [
    serviceOrderKeys.list('s', 'h'),
    inventoryKeys.list('s', 'h', 'items'),
    folioKeys.detail('s', 'h', 'b1'),
    bookingKeys.detail('s', 'h', 'b1'),
    bookingKeys.checkout('s', 'h', 'b1'),
    cashShiftKeys.current('s', 'h'),
  ];
  for (const key of keys) queryClient.setQueryData(key, []);
  await expect(
    run({
      charge: 'BOOKING',
      bookingId: 'b1',
      type: 'FNB',
      note: '  ',
      serveNow: true,
      idempotencyKey: 'k-1',
      items: [{ itemId: 'i', qty: 2 }],
    }),
  ).resolves.toMatchObject({ code: 'DV-0002', status: 'SERVED' });
  expect(calls()).toEqual([
    {
      url: '/api/inventory/accommodations/h/service-orders',
      method: 'POST',
      key: 'k-1',
      body: { bookingId: 'b1', type: 'FNB', serveNow: true, items: [{ itemId: 'i', qty: 2 }] },
    },
  ]);
  for (const key of keys) expect(queryClient.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(true);
  queryClient.clear();
});

it('takes a walk-in payment at once, and places an order to serve later without a key', async () => {
  const { queryClient, run, calls } = setup();
  queryClient.setQueryData(cashBookKeys.summary('s', 'h'), []);
  await run({
    charge: 'WALK_IN',
    type: 'LAUNDRY',
    customerName: ' Anh Minh ',
    paymentMethod: 'CASH',
    serveNow: true,
    idempotencyKey: 'k-2',
    items: [{ itemId: 'i', qty: 1 }],
  });
  await run({ charge: 'WALK_IN', type: 'SPA', serveNow: false, items: [{ itemId: 'i', qty: 3 }] });
  expect(calls().map(({ key, body }) => ({ key, body }))).toEqual([
    {
      key: 'k-2',
      body: {
        type: 'LAUNDRY',
        customerName: 'Anh Minh',
        paymentMethod: 'CASH',
        serveNow: true,
        items: [{ itemId: 'i', qty: 1 }],
      },
    },
    { key: null, body: { type: 'SPA', serveNow: false, items: [{ itemId: 'i', qty: 3 }] } },
  ]);
  expect(queryClient.getQueryState(cashBookKeys.summary('s', 'h'))?.isInvalidated).toBe(true);
  queryClient.clear();
});

it('refuses what the backend would refuse before sending anything', async () => {
  const { queryClient, fetcher, run } = setup();
  const items = [{ itemId: 'i', qty: 1 }];
  // Served at once needs a key (V3); a served walk-in needs its payment method.
  await expect(run({ charge: 'BOOKING', bookingId: 'b1', type: 'FNB', serveNow: true, items })).rejects.toThrow();
  await expect(run({ charge: 'WALK_IN', type: 'FNB', serveNow: true, idempotencyKey: 'k', items })).rejects.toThrow();
  // A booking order is charged to the folio, never paid by a method.
  await expect(
    run({
      charge: 'BOOKING',
      bookingId: 'b1',
      type: 'FNB',
      serveNow: false,
      items,
      paymentMethod: 'CASH',
    } as unknown as CreateServiceOrderInput),
  ).rejects.toThrow();
  await expect(run({ charge: 'WALK_IN', type: 'FNB', serveNow: false, items: [] })).rejects.toThrow();
  await expect(
    run({ charge: 'WALK_IN', type: 'FNB', serveNow: false, items: [{ itemId: 'i', qty: 0 }] }),
  ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  queryClient.clear();
});

it('previews a draft at catalog prices and flags bad quantities or unknown items', () => {
  const catalog = [
    { id: 'a', price: 30000 },
    { id: 'b', price: 15000 },
  ] as CatalogItem[];
  expect(
    serviceOrderDraft(
      [
        { itemId: 'a', qtyText: '2' },
        { itemId: 'b', qtyText: ' 1 ' },
      ],
      catalog,
    ),
  ).toEqual({
    items: [
      { itemId: 'a', qty: 2 },
      { itemId: 'b', qty: 1 },
    ],
    valid: true,
    total: 75000,
  });
  expect(serviceOrderDraft([{ itemId: 'a', qtyText: '0' }], catalog).valid).toBe(false);
  expect(serviceOrderDraft([{ itemId: 'a', qtyText: '1,5' }], catalog).valid).toBe(false);
  expect(serviceOrderDraft([{ itemId: 'x', qtyText: '1' }], catalog).valid).toBe(false);
  expect(serviceOrderDraft([], catalog).valid).toBe(false);
});

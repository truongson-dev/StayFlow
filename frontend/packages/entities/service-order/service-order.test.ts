import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  canCancelOrder,
  canEditOrder,
  isGuestOrder,
  isWalkInOrder,
  orderAmount,
  reservationServiceOrdersQueryOptions,
  nextOrderStatuses,
  pendingGuestCashQueryOptions,
  serviceOrderCollectionQueryOptions,
  serviceOrderKeys,
  serviceOrderCustomer,
  serviceOrderPreviewQueryOptions,
  serviceOrderSchema,
} from '.';

const order = (change: object = {}) => ({
  id: 'o1',
  code: 'DV-0001',
  type: 'FNB',
  bookingId: null,
  customerName: 'Khách lẻ',
  status: 'NEW',
  total: 90000,
  guestTotal: 97200,
  paymentMethod: 'CASH',
  cashEntryId: null,
  note: null,
  items: [{ id: 'x', itemId: 'i', itemName: 'Cà phê', qty: 3, unitPrice: 30000, lineTotal: 90000 }],
  version: 0,
  createdBy: { type: 'STAFF', id: 's' },
  servedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
  ...change,
});

it('treats a bookingless native desk order as a Folio charge rather than a POS sale', () => {
  const native = serviceOrderSchema.parse(
    order({ bookingId: null, reservationId: 'native', paymentMethod: null, status: 'SERVED' }),
  );
  expect(isWalkInOrder(native)).toBe(false);
  expect(isGuestOrder(native)).toBe(false);
  expect(canEditOrder(native)).toBe(true);
  expect(isWalkInOrder(serviceOrderSchema.parse(order()))).toBe(true);
});

it('shows what a walk-in sale collects and the before-VAT total of an order on a folio', () => {
  expect(orderAmount(serviceOrderSchema.parse(order()))).toBe(97200);
  expect(orderAmount(serviceOrderSchema.parse(order({ bookingId: 'b' })))).toBe(90000);
  expect(orderAmount(serviceOrderSchema.parse(order({ reservationId: 'stay' })))).toBe(90000);
});

it('asks the backend what a desk sale collects', async () => {
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), init });
      return Response.json({ total: 90000, guestTotal: 97200 });
    },
  });
  const items = [{ itemId: 'i', qty: 3 }];
  const options = serviceOrderPreviewQueryOptions({ client, sessionScope: 's', accommodationId: 'h' }, items);
  await expect(new QueryClient().fetchQuery(options)).resolves.toEqual({ total: 90000, guestTotal: 97200 });
  expect(requests[0]?.url).toBe('https://test.invalid/api/inventory/accommodations/h/service-orders/preview');
  expect(requests[0]?.init?.method).toBe('POST');
  expect(JSON.parse(String(requests[0]?.init?.body))).toEqual({ items });
});

it('reads only stay and booking pages and excludes sibling room orders', async () => {
  const pages = [
    [
      order({ id: 'native-own', reservationId: 'stay', bookingId: null, createdAt: '2026-09-26T00:00:00Z' }),
      order({ id: 'sibling', reservationId: 'sibling', bookingId: 'b' }),
    ],
    [
      order({ id: 'root', reservationId: null, bookingId: 'b' }),
      order({ id: 'foreign-root', reservationId: null, bookingId: 'other' }),
    ],
  ];
  const requests: string[] = [];
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url) => {
      requests.push(String(url));
      const page = Number(new URL(String(url)).searchParams.get('page'));
      const params = new URL(String(url)).searchParams;
      const selected = pages
        .flat()
        .map((row) => serviceOrderSchema.parse(row))
        .filter((row) =>
          params.has('reservationId')
            ? row.reservationId === params.get('reservationId')
            : row.bookingId === params.get('bookingId'),
        );
      return Response.json({
        items: selected.slice(page, page + 1),
        page,
        size: 1,
        hasNext: page + 1 < selected.length,
      });
    },
  });
  const cache = new QueryClient();
  const d = { client, sessionScope: 's', accommodationId: 'h' };
  const selected = await cache.fetchQuery(reservationServiceOrdersQueryOptions(d, 'stay', 'b'));
  expect(selected.map((entry) => entry.id)).toEqual(['native-own', 'root']);
  expect(requests).toHaveLength(3);
  for (const url of requests) {
    expect(new URL(url).searchParams.has('reservationId') || new URL(url).searchParams.has('bookingId')).toBe(true);
  }
  expect(reservationServiceOrdersQueryOptions(d, 'stay', 'b').queryKey).not.toEqual(
    reservationServiceOrdersQueryOptions(d, 'sibling', 'b').queryKey,
  );
  requests.length = 0;
  const native = await cache.fetchQuery(reservationServiceOrdersQueryOptions(d, 'stay'));
  expect(native.map((entry) => entry.id)).toEqual(['native-own']);
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]!).searchParams.get('reservationId')).toBe('stay');
  cache.clear();
});

it('accepts pending cash collected for a native stay without a Booking', async () => {
  const row = {
    orderId: 'o',
    orderCode: 'SO1',
    bookingId: null,
    bookingCode: null,
    roomId: 'room',
    staffId: 'maid',
    staffName: null,
    amount: 10,
    collectedAt: '2026-09-25T01:00:00Z',
  };
  const cache = new QueryClient();
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher: async () => Response.json([row]) });
  expect(
    await cache.fetchQuery(pendingGuestCashQueryOptions({ client, sessionScope: 's', accommodationId: 'h' })),
  ).toEqual([row]);
});

it('parses orders and mirrors the backend status and edit rules', () => {
  const walkIn = serviceOrderSchema.parse(order());
  const served = serviceOrderSchema.parse(order({ status: 'SERVED', cashEntryId: 'c' }));
  const booked = serviceOrderSchema.parse(order({ bookingId: 'b', paymentMethod: null, status: 'SERVED' }));
  expect(nextOrderStatuses(walkIn)).toEqual(['PREPARING', 'SERVED']);
  expect(nextOrderStatuses(serviceOrderSchema.parse(order({ status: 'PREPARING' })))).toEqual(['SERVED']);
  expect(nextOrderStatuses(served)).toEqual([]);
  expect([canEditOrder(walkIn), canEditOrder(served), canEditOrder(booked)]).toEqual([true, false, true]);
});

it('names the walk-in customer, else the booker beside the booking code, else the code alone', () => {
  expect(serviceOrderCustomer(serviceOrderSchema.parse(order()))).toEqual({ name: 'Khách lẻ', bookingCode: null });
  const booked = order({ bookingId: 'b', customerName: null, bookingCode: 'BK-1', guestName: 'Nguyễn An' });
  expect(serviceOrderCustomer(serviceOrderSchema.parse(booked))).toEqual({ name: 'Nguyễn An', bookingCode: 'BK-1' });
  const unnamed = order({ bookingId: 'b', customerName: null, bookingCode: 'BK-1', guestName: null });
  expect(serviceOrderCustomer(serviceOrderSchema.parse(unnamed))).toEqual({ name: 'BK-1', bookingCode: null });
  const legacy = serviceOrderSchema.parse(order({ bookingId: 'b', customerName: null }));
  expect(serviceOrderCustomer(legacy)).toEqual({ name: null, bookingCode: null });
});

it('reads orders by status', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ items: [order()], page: 0, size: 100, hasNext: false }));
  const queryClient = new QueryClient();
  const d = {
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    sessionScope: 's',
    accommodationId: 'h',
  };
  expect(await queryClient.fetchQuery(serviceOrderCollectionQueryOptions(d, { status: 'NEW' }))).toHaveLength(1);
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    'https://test.invalid/api/inventory/accommodations/h/service-orders?status=NEW&page=0&size=100',
  );
  queryClient.clear();
});

it('leaves a guest order to its task and holds its cancel while its cash waits for reception', () => {
  const guest = (change: object) =>
    serviceOrderSchema.parse(
      order({ bookingId: 'b', paymentMethod: null, reservationId: 'r', taskId: 't', settlement: 'CASH', ...change }),
    );
  const cash = {
    collectedBy: 'maid',
    amount: 90000,
    collectedAt: '2026-09-25T01:00:00Z',
    paymentId: null,
    receivedAt: null,
  };
  const placed = guest({});
  const held = guest({ status: 'SERVED', cash });
  const received = guest({ status: 'SERVED', cash: { ...cash, paymentId: 'p', receivedAt: '2026-09-25T02:00:00Z' } });
  expect([isGuestOrder(placed), isGuestOrder(serviceOrderSchema.parse(order()))]).toEqual([true, false]);
  expect([nextOrderStatuses(placed), canEditOrder(placed), canEditOrder(held)]).toEqual([[], false, false]);
  expect([canCancelOrder(placed), canCancelOrder(held), canCancelOrder(received)]).toEqual([true, false, true]);
});

it.each([
  { filter: {}, query: '' },
  { filter: { bookingId: 'b' }, query: '?bookingId=b' },
  { filter: { reservationId: 'stay' }, query: '?reservationId=stay' },
  { filter: { bookingId: 'b', reservationId: 'stay' }, query: '?bookingId=b&reservationId=stay' },
])('reads pending guest cash with the requested filter $query', async ({ filter, query }) => {
  const row = {
    orderId: 'o1',
    orderCode: 'SO26-0001',
    bookingId: 'b',
    bookingCode: 'BK-1',
    roomId: 'room-1',
    staffId: 'maid',
    staffName: 'Lan',
    amount: 45000,
    collectedAt: '2026-09-25T01:00:00Z',
  };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([row]));
  const queryClient = new QueryClient();
  const d = {
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    sessionScope: 's',
    accommodationId: 'h',
  };
  expect(await queryClient.fetchQuery(pendingGuestCashQueryOptions(d, filter))).toEqual([row]);
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    `https://test.invalid/api/inventory/accommodations/h/service-orders/guest-cash${query}`,
  );
  queryClient.clear();
});

it('keeps each walk-in cash list separate from other stays and the hotel-wide cache', async () => {
  const rows = ['stay-a', 'stay-b'].map((id) => ({
    orderId: `order-${id}`,
    orderCode: id,
    bookingId: null,
    bookingCode: null,
    roomId: `room-${id}`,
    staffId: 'maid',
    staffName: 'Lan',
    amount: 45000,
    collectedAt: '2026-09-25T01:00:00Z',
  }));
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    const stay = new URL(String(url)).searchParams.get('reservationId');
    return Response.json(stay ? rows.filter((row) => row.orderId === `order-${stay}`) : rows);
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const d = {
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    sessionScope: 's',
    accommodationId: 'h',
  };
  expect(await queryClient.fetchQuery(pendingGuestCashQueryOptions(d))).toEqual(rows);
  expect(await queryClient.fetchQuery(pendingGuestCashQueryOptions(d, { reservationId: 'stay-a' }))).toEqual([rows[0]]);
  expect(await queryClient.fetchQuery(pendingGuestCashQueryOptions(d, { reservationId: 'stay-b' }))).toEqual([rows[1]]);
  expect(queryClient.getQueryData(serviceOrderKeys.pendingCash('s', 'h'))).toEqual(rows);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(serviceOrderKeys.pendingCash('s', 'h', { bookingId: 'b', reservationId: 'stay-a' })).not.toEqual(
    serviceOrderKeys.pendingCash('s', 'h', { bookingId: 'other', reservationId: 'stay-a' }),
  );
  queryClient.clear();
});

it('keeps native stay identity without inventing a Booking or POS customer', () => {
  const stay = serviceOrderSchema.parse(
    order({
      bookingId: null,
      customerName: null,
      reservationId: 'stay-108',
      reservationCode: 'STAY0108',
      roomCode: '108',
      guestName: 'Lê An',
    }),
  );
  expect(isWalkInOrder(stay)).toBe(false);
  expect(serviceOrderCustomer(stay)).toEqual({ name: 'Lê An', bookingCode: null });
  expect(stay.roomCode).toBe('108');
  expect(serviceOrderCustomer({ ...stay, guestName: null })).toEqual({ name: 'STAY0108', bookingCode: null });
  expect(stay.bookingId).toBeNull();
});

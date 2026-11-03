import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
const read = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  failed: false,
  pending: false,
  orders: [
    {
      id: 'mine',
      code: 'DV-01',
      cash: { collectedBy: 'bp1', amount: 108000, collectedAt: '2026-11-10T13:15:00Z', paymentId: null },
    },
    {
      id: 'received',
      code: 'ALREADY-RECEIVED',
      cash: { collectedBy: 'bp1', amount: 999, collectedAt: '2026-11-10T13:00:00Z', paymentId: 'payment' },
    },
  ],
  cash: [
    { orderId: 'mine', staffId: 'bp1', staffName: 'Buồng phòng 1' },
    { orderId: 'other-stay', staffId: 'bp2', staffName: 'Buồng phòng 2' },
  ],
}));
vi.mock('@di/ui', () => ({
  Text: 'span',
  YStack: 'div',
  LoadFailedState: ({ message }: { message: string }) => message,
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...args: unknown[]) =>
      args.reduce<string>((text, arg, i) => text.replaceAll(`{${i}}`, String(arg)), key),
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', async () => {
  const { formatZonedTimeDate } = await import('@repo/shared/lib');
  return { formatDateTime: formatZonedTimeDate };
});
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: read.mockImplementation(({ queryKey }: { queryKey: readonly unknown[] }) => ({
    data: queryKey.includes('guest-cash') ? state.cash : state.orders,
    isPending: state.pending,
    isError: state.failed,
  })),
}));
import { CheckoutPendingCash } from './checkout-pending-cash';
const fetcher = vi.fn<(url: string) => Promise<Response>>(async () => Response.json([]));
const deps = {
  client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher: (url) => fetcher(String(url)) }),
  sessionScope: 'session',
  accommodationId: 'hotel',
};
const render = () =>
  renderToStaticMarkup(<CheckoutPendingCash deps={deps} reservationId="stay" timeZone="Asia/Ho_Chi_Minh" />);
beforeEach(() => {
  vi.stubGlobal('React', React);
  state.failed = false;
  state.pending = false;
  read.mockClear();
  fetcher.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  { bookingId: undefined, reservationId: 'stay', expected: 'reservationId=stay' },
  { bookingId: 'booking', reservationId: 'stay', expected: 'bookingId=booking' },
  { bookingId: 'booking', reservationId: undefined, expected: 'bookingId=booking' },
])('requests only the cash scope $expected at checkout', async ({ bookingId, reservationId, expected }) => {
  renderToStaticMarkup(
    <CheckoutPendingCash deps={deps} bookingId={bookingId} reservationId={reservationId} timeZone="Asia/Ho_Chi_Minh" />,
  );
  const options = read.mock.calls.find(([query]) => query.queryKey.includes('guest-cash'))![0];
  expect(options.enabled).toBe(true);
  await options.queryFn({ signal: new AbortController().signal });
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    `https://test.invalid/api/inventory/accommodations/hotel/service-orders/guest-cash?${expected}`,
  );
});

it('names only pending money of this stay, with the original holder and collection time', () => {
  const html = render();
  expect(html).toContain('DV-01');
  expect(html).toContain('108.000');
  expect(html).toContain('Người thu / đang giữ: Buồng phòng 1');
  expect(html).toContain('20:15 10/11/2026');
  expect(html).toContain('hoàn thành kiểm phòng không chuyển trách nhiệm giữ tiền');
  expect(html).not.toContain('Buồng phòng 2');
  expect(html).not.toContain('ALREADY-RECEIVED');
});

it('shows a load failure without exposing cached money after a forbidden response', () => {
  state.failed = true;
  const html = render();
  expect(html).toContain('Chưa tải được khoản tiền');
  expect(html).not.toContain('Buồng phòng 1');
});

it('distinguishes loading from having no outstanding cash', () => {
  state.pending = true;
  expect(render()).toContain('Đang tải khoản tiền');
});

it('shows no pending-cash warning when every order has been received', () => {
  const original = state.orders;
  try {
    state.orders = state.orders.filter((order) => order.cash.paymentId !== null);
    expect(render()).toBe('');
  } finally {
    state.orders = original;
  }
});

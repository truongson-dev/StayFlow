import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { serviceOrderSchema } from '@repo/entities/service-order';
const state = vi.hoisted(() => ({
  staff: [
    { id: 'bp1', name: 'Buồng phòng 1' },
    { id: 'bp2', name: 'Buồng phòng 2' },
    { id: 'desk', name: 'Lễ tân ca sau' },
  ],
  activities: [{ id: 'claim', action: 'claim', actorStaffId: 'bp1', occurredAt: '2026-11-10T13:00:00Z', details: {} }],
  receiver: { targetId: 'order', actorId: 'desk', actorName: 'Lễ tân được lưu trong nhật ký' },
  account: {
    folios: [
      {
        folio: {
          payments: [
            { id: 'other-payment', receivedBy: { type: 'STAFF', id: 'bp2' } },
            { id: 'payment', receivedBy: { type: 'STAFF', id: 'desk' } },
          ],
        },
      },
    ],
  },
}));
vi.mock('@di/ui', () => ({ Button: 'button', Text: 'span', YStack: 'div', LoadFailedState: 'LoadFailedState' }));
vi.mock('@di/ui/desktop.web', () => ({ DesktopOverlay: 'div' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...args: unknown[]) =>
      args.reduce<string>((text, arg, i) => text.replaceAll(`{${i}}`, String(arg)), key),
    message: (value: { key: string }) => value.key,
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', async () => {
  const { formatZonedTimeDate } = await import('@repo/shared/lib');
  return { formatDateTime: formatZonedTimeDate };
});
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  // Disabled queries can still contain cache: the view must also guard presentation by permission.
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({ data: queryKey[0] === 'staff' ? state.staff : state.account }),
  useInfiniteQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: { pages: [{ items: queryKey[0] === 'task' ? state.activities : [state.receiver] }] },
    isSuccess: true,
  }),
}));
import { ReservationServiceCash } from './reservation-service-cash';
import { ReservationServiceActivity } from './reservation-service-activity';

const order = serviceOrderSchema.parse({
  id: 'order',
  code: 'DV-01',
  type: 'OTHER',
  bookingId: null,
  reservationId: 'stay',
  taskId: 'delivery',
  customerName: null,
  status: 'SERVED',
  total: 100000,
  guestTotal: 108000,
  paymentMethod: null,
  cashEntryId: null,
  note: null,
  items: [],
  version: 1,
  createdBy: { type: 'STAFF', id: 'desk' },
  servedAt: '2026-11-10T13:15:00Z',
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-11-10T12:00:00Z',
  updatedAt: '2026-11-10T13:15:00Z',
  cash: { collectedBy: 'bp1', amount: 108000, collectedAt: '2026-11-10T13:15:00Z', paymentId: null, receivedAt: null },
});
const deps = {
  client: createHttpClient({ baseUrl: 'https://test.invalid' }),
  queryClient: new QueryClient(),
  sessionScope: 'session',
  getScope: () => 'session',
  accommodationId: 'hotel',
};

beforeEach(() => vi.stubGlobal('React', React));
afterEach(() => vi.unstubAllGlobals());

it('shows the original collector, cash including VAT and the hotel time after another shift takes over', () => {
  const html = renderToStaticMarkup(
    <ReservationServiceCash order={order} collectorName="Buồng phòng 1" timeZone="Asia/Ho_Chi_Minh" />,
  );
  expect(html).toContain('Người thu: Buồng phòng 1');
  expect(html).toContain('108.000');
  expect(html).toContain('20:15 10/11/2026');
  expect(html).toContain('Lễ tân chưa xác nhận nhận tiền');
  expect(html).not.toContain('Buồng phòng 2');
});

it('retains the collector after reception confirms receipt and falls back to the recorded staff id', () => {
  const received = { ...order, cash: { ...order.cash!, paymentId: 'payment', receivedAt: '2026-11-11T02:00:00Z' } };
  const html = renderToStaticMarkup(<ReservationServiceCash order={received} timeZone="Asia/Ho_Chi_Minh" />);
  expect(html).toContain('Nhân viên bp1');
  expect(html).toContain('09:00 11/11/2026');
  expect(html).not.toContain('chưa xác nhận');
});

it('shows who accepted the delivery and the receipt author captured in audit', () => {
  const received = { ...order, cash: { ...order.cash!, paymentId: 'payment', receivedAt: '2026-11-11T02:00:00Z' } };
  const html = renderToStaticMarkup(
    <ReservationServiceActivity
      deps={deps}
      order={received}
      timeZone="Asia/Ho_Chi_Minh"
      can={() => true}
      onClose={vi.fn()}
    />,
  );
  expect(html).toContain('Người thực hiện: Buồng phòng 1');
  expect(html).toContain('Lễ tân được lưu trong nhật ký');
  expect(html).not.toContain('Buồng phòng 2');
});

it('resolves the exact receipt from the folio when audit access is unavailable', () => {
  const received = { ...order, cash: { ...order.cash!, paymentId: 'payment', receivedAt: '2026-11-11T02:00:00Z' } };
  const html = renderToStaticMarkup(
    <ReservationServiceActivity
      deps={deps}
      order={received}
      timeZone="Asia/Ho_Chi_Minh"
      can={(permission) => permission !== 'audit.event.read'}
      onClose={vi.fn()}
    />,
  );
  expect(html).toContain('Lễ tân ca sau');
  expect(html).not.toContain('Lễ tân được lưu trong nhật ký');
  expect(html).not.toContain('Buồng phòng 2');
});

it('hides cached task, directory, audit and payment details when their read permissions are absent', () => {
  const received = { ...order, cash: { ...order.cash!, paymentId: 'payment', receivedAt: '2026-11-11T02:00:00Z' } };
  const html = renderToStaticMarkup(
    <ReservationServiceActivity
      deps={deps}
      order={received}
      timeZone="Asia/Ho_Chi_Minh"
      can={() => false}
      onClose={vi.fn()}
    />,
  );
  expect(html).not.toContain('Buồng phòng 1');
  expect(html).not.toContain('Lễ tân ca sau');
  expect(html).not.toContain('Lễ tân được lưu trong nhật ký');
  expect(html).toContain('Cần quyền xem công việc');
  expect(html).toContain('Cần quyền xem thanh toán');
});

it('does not label a room-charge order as cash already paid', () => {
  const html = renderToStaticMarkup(
    <ReservationServiceCash order={{ ...order, cash: null, settlement: 'ROOM' }} timeZone="Asia/Ho_Chi_Minh" />,
  );
  expect(html).toBe('');
});

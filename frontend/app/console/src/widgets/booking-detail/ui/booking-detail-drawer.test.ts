import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({
  charges: [] as { type: string; refType?: string | null; amount: number; vatAmount: number }[],
  depositTarget: null as number | null,
}));
vi.mock('@di/ui', async () =>
  Object.fromEntries(
    [
      'LoadFailedState',
      'ToastNotice',
      'Button',
      'StatusPill',
      'Text',
      'XStack',
      'YStack',
      'Bed',
      'Clipboard',
      'ClipboardPen',
      'Phone',
      'TriangleAlert',
      'User',
      'Wallet',
      'ArrowRight',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/desktop.web', () => ({ DesktopOverlay: 'DesktopOverlay' }));
vi.mock('@di/ui/record-detail.web', () =>
  Object.fromEntries(
    [
      'RecordCard',
      'RecordFields',
      'RecordIdentity',
      'RecordRange',
      'RecordSection',
      'RecordSummary',
      'RecordToolbar',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: String, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', () => ({
  bookingRoomStatusTone: () => 'neutral',
  bookingStatusTone: () => 'neutral',
  formatDateTime: String,
  ratePlanLabel: String,
  requestError: String,
}));
const folio = () => ({
  subtotal: 500000,
  vat: 0,
  total: 500000,
  paid: 0,
  balance: 500000,
  charges: state.charges.map((charge) => ({ ...charge, unitAmount: charge.amount, quantity: 1 })),
  payments: [],
});
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: (options: { queryKey: readonly unknown[] }) => ({
    isPending: false,
    isError: false,
    data: options.queryKey.includes('folio')
      ? folio()
      : {
          id: 'booking',
          code: 'BK26-0048',
          status: 'CANCELLED',
          source: 'DIRECT',
          booker: { guestId: 'guest', fullName: 'Nguyễn An' },
          stayingGuest: null,
          checkIn: '2026-10-24T05:37:00Z',
          checkOut: '2026-10-26T05:37:00Z',
          voucherCode: null,
          holdExpiresAt: null,
          cancelReason: 'Khách đổi lịch',
          note: null,
          roomsTotal: 0,
          rooms: [],
          folio: { total: 500000, vat: 0, paid: 0, balance: 500000 },
          depositTarget: state.depositTarget,
        },
  }),
}));
import { BookingDetailDrawer } from './booking-detail-drawer';

type Node = { type: unknown; props: { [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [
          value as Node,
          ...['children', 'aside', 'footer', 'headerContent'].flatMap((key) => nodes((value as Node).props[key])),
        ]
      : [];
const drawer = () =>
  nodes(
    BookingDetailDrawer({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'staff',
      accommodationId: 'hotel',
      bookingId: 'booking',
      timeZone: 'Asia/Ho_Chi_Minh',
      onClose: vi.fn(),
    }),
  );

beforeEach(() => {
  state.charges = [{ type: 'CANCELLATION_FEE', amount: 500000, vatAmount: 0 }];
  state.depositTarget = null;
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('shows the suggested deposit only when the booking still asks for one', () => {
  const row = () =>
    drawer()
      .filter((node) => node.type === 'RecordSummary')
      .flatMap((node) => node.props.rows as { label: string; value: string }[])
      .find((summary) => summary.label === 'Tiền cọc đề nghị');
  expect(row()).toBeUndefined();
  state.depositTarget = 125000;
  expect(row()).toBeDefined();
});

vi.mock('@/shared/ui', () => ({ ConsoleDataTable: 'DataTable' }));
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { BookingFolios, FolioAccount } from '@repo/entities/folio';
import { createHttpClient } from '@repo/shared/api';
import { formatMoney } from '@repo/shared/lib';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], data: undefined as unknown }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: () => ({ current: null }),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = initial;
    return [
      state.hooks[index],
      (value: unknown) => {
        state.hooks[index] = value;
      },
    ];
  },
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    ['Button', 'Check', 'Clock', 'Clipboard', 'LoadFailedState', 'Text', 'ToastNotice', 'XStack', 'YStack'].map(
      (name) => [name, name],
    ),
  ),
);
vi.mock('@di/ui/desktop.web', () =>
  Object.fromEntries(['ChoiceField', 'DesktopOverlayActions'].map((name) => [name, name])),
);
vi.mock('@di/ui/record-detail.web', () => ({ RecordSummary: 'RecordSummary' }));
vi.mock('./folio-money-dialog', () => ({ FolioMoneyDialog: 'FolioMoneyDialog' }));
vi.mock('./folio-statement-dialog', () => ({ FolioStatementDialog: 'FolioStatementDialog' }));
vi.mock('../lib/use-folio-rooms', () => ({
  useFolioRooms: () => (id: string) => ({ 'stay-108': { roomCode: '108' }, 'stay-109': { roomCode: '109' } })[id],
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce<string>((text, value, index) => text.replace(`{${index}}`, String(value)), key),
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({ formatDate: String, paymentMethodLabels: {} }));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: () => ({ data: state.data, dataUpdatedAt: 1, refetch: vi.fn() }),
}));
import { CheckoutSettlement } from './checkout-settlement';

const at = '2026-10-24T00:00:00Z';
const money = (amount: number) => formatMoney(amount, 'vi-VN');
const account = (
  id: string,
  balance: number,
  roomIds: readonly string[],
  kinds: ('STAY' | 'SERVICE')[],
): FolioAccount => ({
  folio: {
    id,
    bookingId: 'booking',
    status: 'OPEN',
    closedAt: null,
    subtotal: balance,
    vat: 0,
    total: balance,
    paid: 0,
    balance,
    charges: [],
    payments: [],
    transfers: [],
    createdAt: at,
    updatedAt: at,
  },
  rooms: roomIds.map((reservationId) => ({ reservationId, kinds })),
});
const separate: BookingFolios = {
  mode: 'SEPARATE',
  folios: [
    account('room-108', 100, ['stay-108'], ['STAY', 'SERVICE']),
    account('room-109', 200, ['stay-109'], ['STAY', 'SERVICE']),
  ],
};
const sharedStay: BookingFolios = {
  mode: 'SHARED_STAY',
  folios: [
    account('group', 300, ['stay-108', 'stay-109'], ['STAY']),
    account('service-108', 40, ['stay-108'], ['SERVICE']),
    account('service-109', 50, ['stay-109'], ['SERVICE']),
  ],
};
type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const dependencies = {
  client: createHttpClient({ baseUrl: 'https://api.test' }),
  queryClient: new QueryClient(),
  sessionScope: 'staff',
  getScope: () => 'staff',
  accommodationId: 'hotel',
};
const render = ({
  folioId = null as string | null,
  wholeBooking = false,
  required = true,
  can = (permission: string) => permission !== 'property.accommodation.read',
} = {}) => {
  state.cursor = 0;
  return nodes(
    CheckoutSettlement({
      dependencies,
      stay: { id: 'stay-108', bookingId: 'booking' },
      folioId,
      wholeBooking,
      can,
      onPending: vi.fn(),
      required,
      busy: false,
      onSettled: vi.fn(),
      billHeading: '108, 109',
      billDetails: [{ label: 'Phòng trong đặt phòng', value: '108, 109' }],
      timeZone: 'Asia/Ho_Chi_Minh',
    }),
  );
};
type Options = Parameters<typeof render>[0];
const button = (options: Options, label: string) =>
  render(options).find((node) => node.type === 'Button' && [node.props.children].flat().includes(label));
const press = (options: Options, label: string) => (button(options, label)!.props.onPress as () => void)();
const picker = (options: Options) => render(options).find((node) => node.type === 'ChoiceField');
const shows = (options: Options, text: string) =>
  render(options).some((node) => node.type === 'Text' && node.props.children === text);
beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.data = separate;
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('shows only money still to collect and waits for service cash receipt before settlement', () => {
  const pending = account('pending', 550000, ['stay-108'], ['STAY', 'SERVICE']);
  pending.folio.pendingCashAmount = 50000;
  state.data = { mode: 'SHARED_ALL', folios: [pending] };
  const options = { folioId: 'pending' };
  expect(render(options).find((node) => node.type === 'RecordSummary')?.props.balance).toMatchObject({
    value: money(500000),
  });
  pending.folio.balance = 50000;
  expect(render(options).find((node) => node.type === 'RecordSummary')?.props.balance).toMatchObject({
    value: money(0),
  });
  expect(button(options, 'Thu tiền')?.props.disabled).toBe(true);
  expect(button(options, 'Chuyển cho bên khác trả…')?.props.disabled).toBe(true);
  expect(shows(options, 'Khách đã trả đủ, chờ bàn giao')).toBe(true);
  expect(shows(options, 'Đã xử lý thanh toán')).toBe(false);
  pending.folio.pendingCashAmount = 0;
  pending.folio.balance = 500000;
  expect(button(options, 'Chuyển cho bên khác trả…')?.props.disabled).toBeFalsy();
});

it('opens on the account the server settles next and collects on that account', () => {
  state.data = sharedStay;
  const options = { folioId: 'service-108' };
  expect(picker(options)?.props).toMatchObject({
    value: 'service-108',
    options: [
      { value: 'group', label: `Tiền lưu trú của đoàn · Còn phải thu ${money(300)}` },
      { value: 'service-108', label: `Dịch vụ phòng 108 · Còn phải thu ${money(40)}` },
    ],
  });
  press(options, 'Thu tiền');
  expect(render(options).find((node) => node.type === 'FolioMoneyDialog')?.props).toMatchObject({
    action: 'payment',
    prefill: true,
    accountLabel: 'Dịch vụ phòng 108',
    account: { folio: { id: 'service-108' } },
    roomId: 'stay-108',
  });
});

it('asks only for the account the server names, the other one can wait', () => {
  state.data = sharedStay;
  const options = { folioId: 'service-108' };
  expect(shows(options, 'Chờ thanh toán')).toBe(true);
  (picker(options)!.props.onValueChange as (value: string) => void)('group');
  expect(shows(options, 'Chưa cần thu chi phí này lúc này')).toBe(true);
  expect(button(options, 'Thu tiền')).toBeUndefined();
});

it('walks a whole-booking checkout through every account, keeping balances apart', () => {
  const options = { wholeBooking: true };
  state.data = {
    ...separate,
    folios: [account('room-108', -70, ['stay-108'], ['STAY', 'SERVICE']), separate.folios[1]!],
  };
  expect(picker(options)?.props.options).toEqual([
    { value: 'room-108', label: `Chi phí phòng 108 · Cần hoàn lại ${money(70)}` },
    { value: 'room-109', label: `Chi phí phòng 109 · Còn phải thu ${money(200)}` },
  ]);
  expect(shows(options, 'Chờ hoàn tiền')).toBe(true);
  press(options, 'Hoàn tiền');
  expect(render(options).find((node) => node.type === 'FolioMoneyDialog')?.props).toMatchObject({
    action: 'refund',
    account: { folio: { id: 'room-108' } },
  });
  (picker(options)!.props.onValueChange as (value: string) => void)('room-109');
  expect(shows(options, 'Chờ thanh toán')).toBe(true);
  expect(render(options).some((node) => node.type === 'FolioMoneyDialog')).toBe(false);
});

it('shows no account picker when a room has one account', () => {
  const options = { folioId: 'room-108' };
  expect(picker(options)).toBeUndefined();
  expect(shows(options, 'Chi phí phòng 108')).toBe(true);
  press(options, 'Xem chi tiết bill');
  expect(render(options).find((node) => node.type === 'FolioStatementDialog')?.props).toMatchObject({
    accountLabel: 'Chi phí phòng 108',
    account: { folio: { id: 'room-108' } },
    heading: '108, 109',
  });
});

it('asks for nothing while settlement is not required', () => {
  const options = { folioId: 'room-108', required: false };
  expect(shows(options, 'Chưa cần thu chi phí này lúc này')).toBe(true);
  for (const label of ['Thu tiền', 'Hoàn tiền', 'Chuyển cho bên khác trả…'])
    expect(button(options, label)).toBeUndefined();
});

it('keeps the action visible but disabled for staff who may not take money', () => {
  const options = { folioId: 'room-108', can: (permission: string) => permission !== 'billing.payment.create' };
  expect(button(options, 'Thu tiền')?.props.disabled).toBe(true);
});

it('tells staff who may not read money to ask someone who can', () => {
  const none = () => false;
  expect(shows({ can: none }, 'Liên hệ người có quyền thanh toán để xử lý chi phí.')).toBe(true);
  expect(shows({ can: none, required: false }, 'Hệ thống đã kiểm tra điều kiện thanh toán.')).toBe(true);
});

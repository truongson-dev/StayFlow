import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BookingFolios, FolioAccount as Account } from '@repo/entities/folio';
import type { ManagedReservation } from '@repo/entities/reservation';
import { createHttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  query: { data: undefined, isError: false, isPending: false } as Record<string, unknown>,
  options: undefined as { enabled?: boolean; queryKey?: unknown } | undefined,
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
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
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useQuery: (options: typeof state.options) => {
    state.options = options;
    return state.query;
  },
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'ArrowLeft',
      'ArrowRight',
      'Button',
      'ChevronDown',
      'ExternalLink',
      'LoadFailedState',
      'RefreshCw',
      'StatusPill',
      'Text',
      'ToastNotice',
      'XStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/desktop.web', () => ({ CardActionsMenu: 'CardActionsMenu', DesktopOverlay: 'DesktopOverlay' }));
vi.mock('./folio-account', () => ({
  FolioAccount: 'FolioAccount',
  folioActionPermissions: {
    payment: 'pay',
    refund: 'refund',
    receivable: 'receivable',
    fee: 'adjust',
    reduction: 'adjust',
  },
}));
vi.mock('./folio-money-dialog', () => ({ FolioMoneyDialog: 'FolioMoneyDialog' }));
vi.mock('./folio-statement-dialog', () => ({ FolioStatementDialog: 'FolioStatementDialog' }));
vi.mock('./reservation-folio.module.css', () => ({ default: { columns: 'columns' } }));
vi.mock('../lib/use-folio-rooms', () => ({
  useFolioRooms: () => (id: string) => ({ a: room('a', '201'), b: room('b', '202') })[id],
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce<string>((text, value, index) => text.replace(`{${index}}`, String(value)), key),
    message: (value: { key?: string }) => value.key ?? String(value),
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({
  formatDate: String,
  paymentMethodLabels: {},
  requestError: () => ({ key: 'Lỗi' }),
  useActiveScope: (get: unknown) => get,
}));
import { ReservationFolioDialog } from './reservation-folio-dialog';

const at = '2026-11-01T00:00:00Z';
function room(id: string, roomCode: string) {
  return { id, roomCode, checkIn: at, checkOut: '2026-11-03T00:00:00Z' };
}
const account = (id: string, balance: number, rooms: Record<string, readonly ('STAY' | 'SERVICE')[]>): Account => ({
  folio: {
    id,
    bookingId: 'booking',
    status: 'OPEN',
    closedAt: null,
    subtotal: 0,
    vat: 0,
    total: 0,
    paid: 0,
    balance,
    charges: [],
    payments: [],
    transfers: [],
    createdAt: at,
    updatedAt: at,
  },
  rooms: Object.entries(rooms).map(([reservationId, kinds]) => ({ reservationId, kinds: [...kinds] })),
});
const both = ['STAY', 'SERVICE'] as const;
const sharedAll: BookingFolios = { mode: 'SHARED_ALL', folios: [account('all', 500, { a: both, b: both })] };
const separate: BookingFolios = {
  mode: 'SEPARATE',
  folios: [account('fa', 100, { a: both }), account('fb', 200, { b: both })],
};
const sharedStay: BookingFolios = {
  mode: 'SHARED_STAY',
  folios: [
    account('stay', 300, { a: ['STAY'], b: ['STAY'] }),
    account('sa', 40, { a: ['SERVICE'] }),
    account('sb', 50, { b: ['SERVICE'] }),
  ],
};
const single: BookingFolios = { mode: 'SHARED_ALL', folios: [account('one', 100, { a: both })] };
const stay = {
  ...room('a', '201'),
  code: 'STAY1',
  bookingId: 'booking',
  occupants: [{ isPrimary: true, fullName: 'Nguyễn An' }],
} as unknown as ManagedReservation;
type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [
          value as Node,
          ...nodes((value as Node).props.children),
          ...nodes((value as Node).props.headerContent),
          ...nodes((value as Node).props.footer),
          ...nodes((value as Node).props.heading),
        ]
      : [];
const onClose = vi.fn();
const onOpenReservation = vi.fn();
const onOpenInvoices = vi.fn();
const render = (can: (permission: string) => boolean = () => true) => {
  state.cursor = 0;
  return nodes(
    ReservationFolioDialog({
      dependencies: {
        client: createHttpClient({ baseUrl: 'https://api.test' }),
        sessionScope: 'staff',
        accommodationId: 'hotel',
      },
      stay,
      timeZone: 'Asia/Ho_Chi_Minh',
      can,
      onClose,
      onOpenReservation,
      onOpenInvoices,
    }),
  );
};
const shown = (data: BookingFolios) => {
  state.query = { ...state.query, data };
  return render();
};
const columns = (tree: Node[]) => tree.filter((node) => node.type === 'FolioAccount');
const ids = (tree: Node[]) => columns(tree).map((node) => (node.props.folio as Account['folio']).id);
const texts = (tree: Node[]) =>
  tree.filter((node) => node.type === 'Text').flatMap((node) => [node.props.children].flat());
const picker = (tree: Node[]) => tree.find((node) => node.type === 'CardActionsMenu');
const pick = (tree: Node[], label: string) =>
  (picker(tree)!.props.options as { label: string; onSelect: () => void }[]).find((o) => o.label === label)!.onSelect();

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.query = { data: undefined, isError: false, isPending: false, isFetching: false, refetch: vi.fn() };
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('shows a one-room booking without any talk of how a group pays', () => {
  const tree = shown(single);
  expect(ids(tree)).toEqual(['one']);
  expect(texts(tree)).not.toContain('Trả chung - toàn phần');
  expect(picker(tree)).toBeUndefined();
});

it('shows the whole group on one account when it pays together', () => {
  const tree = shown(sharedAll);
  expect(ids(tree)).toEqual(['all']);
  expect(texts(tree)).toContain('Trả chung - toàn phần');
  expect(picker(tree)).toBeUndefined();
  expect(tree.filter((node) => node.type === 'Button').map((node) => [node.props.children].flat()[0])).toEqual(
    expect.arrayContaining(['Phòng 201', 'Phòng 202']),
  );
});

it('shows one room account at a time when rooms pay apart, and opens the room the desk came from', () => {
  const tree = shown(separate);
  expect(ids(tree)).toEqual(['fa']);
  expect(texts(tree)).toContain('Trả riêng');
  pick(tree, 'Phòng 202');
  expect(ids(render())).toEqual(['fb']);
});

it('puts the group stay beside the room services, and the room choice only moves the services', () => {
  const tree = shown(sharedStay);
  expect(ids(tree)).toEqual(['stay', 'sa']);
  expect(texts(tree)).toContain('Trả chung - lưu trú');
  expect(columns(tree)[0]!.props.heading).toMatchObject({ props: { children: 'Tiền lưu trú của đoàn' } });
  expect(columns(tree).every((node) => node.props.transferBelow === true)).toBe(true);
  pick(tree, 'Phòng 202');
  expect(ids(render())).toEqual(['stay', 'sb']);
});

it('opens each action on the account it was pressed on, for the room being looked at', () => {
  const tree = shown(sharedStay);
  (columns(tree)[1]!.props.onAction as (action: string) => void)('payment');
  expect(render().find((node) => node.type === 'FolioMoneyDialog')?.props).toMatchObject({
    action: 'payment',
    account: { folio: { id: 'sa' } },
    accountLabel: 'Dịch vụ phòng 201',
    roomId: 'a',
  });
});

it('keeps the transfer link in the footer of a lone account with money left to pay', () => {
  const link = (data: BookingFolios) =>
    shown(data).find(
      (node) => node.type === 'Button' && [node.props.children].flat().includes('Chuyển cho bên khác trả'),
    );
  expect(link(sharedAll)).toBeDefined();
  expect(link(sharedStay)).toBeUndefined();
  expect(link({ ...single, folios: [account('paid', 0, { a: both })] })).toBeUndefined();
});

it('hands invoices over only to staff who may read them', () => {
  state.query = { ...state.query, data: single };
  expect(columns(render())[0]!.props.onInvoices).toBe(onOpenInvoices);
  expect(columns(render((code) => code !== 'einvoice.invoice.read'))[0]!.props.onInvoices).toBeUndefined();
});

it('shows no money from an older read once a refetch fails', () => {
  state.query = { ...state.query, data: sharedAll, isError: true, error: new Error('down') };
  const tree = render();
  expect(columns(tree)).toEqual([]);
  expect(tree.some((node) => node.type === 'LoadFailedState')).toBe(true);
});

it('never reads money for staff without the permission', () => {
  state.query = { ...state.query, data: sharedAll };
  const tree = render((code) => code !== 'billing.folio.read');
  expect(state.options?.enabled).toBe(false);
  expect(columns(tree)).toEqual([]);
  expect(texts(tree)).toContain('Bạn không có quyền xem chi phí.');
});

it('says it is loading rather than leaving the dialog empty', () => {
  state.query = { ...state.query, isPending: true };
  expect(texts(render())).toContain('Đang tải chi phí…');
});

it('moves to a room from the header', () => {
  const tree = shown(sharedAll);
  const button = tree.find((node) => node.type === 'Button' && [node.props.children].flat()[0] === 'Phòng 202')!;
  (button.props.onPress as () => void)();
  expect(onOpenReservation).toHaveBeenCalledWith('b');
});

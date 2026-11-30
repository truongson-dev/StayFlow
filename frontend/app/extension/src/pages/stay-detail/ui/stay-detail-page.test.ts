import { beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { MyAccess } from '@repo/entities/access';
import { ApiRequestError, type HttpClient } from '@repo/shared/api';
import type { StayDetail } from '../model/stay-detail';

const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  detail: undefined as unknown,
  error: null as unknown,
  input: undefined as unknown,
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = typeof next === 'function' ? next(state.hooks[index]) : next;
      },
    ];
  },
}));
vi.mock('../model/use-stay-detail', () => ({
  useStayDetail: (input: unknown) => {
    state.input = input;
    return { detail: state.detail, timeZone: undefined, pending: false, error: state.error, refetch: vi.fn() };
  },
}));
vi.mock('@di/ui', () => ({
  uiNamespace: 'di-ui',
  uiCatalogs: {},
  ...Object.fromEntries(['Button', 'QrCode', 'Text', 'XStack', 'YStack'].map((name) => [name, name])),
}));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@/shared/lib', async () => ({
  ...(await import('../../../shared/lib')),
  formatStayDay: (value: string) => value.slice(0, 10),
  formatStayClock: (value: string) => value.slice(11, 16),
  roomTypeLabel: String,
  translateUi: (key: string, ...values: unknown[]) =>
    key.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])),
  useNavigationState: vi.fn(),
}));
vi.mock('@/widgets/guest-identity', () => ({ GuestIdentityDialog: 'GuestIdentityDialog' }));
vi.mock('@/widgets/stay-occupants', () => ({ StayOccupants: 'StayOccupants' }));
vi.mock('@/widgets/arrival-success', () => ({ StayReceipt: 'StayReceipt' }));
vi.mock('@/widgets/operation-feedback', () => ({ QueryFeedback: 'QueryFeedback' }));

import { StayDetailPage } from './stay-detail-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
// Local presentational components render inline, so their text is part of the page tree.
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? typeof (value as Node).type === 'function'
        ? nodes(((value as Node).type as (props: unknown) => unknown)((value as Node).props))
        : [value as Node, ...nodes((value as Node).props.children)]
      : [];
const stay: StayDetail = {
  id: 'reservation',
  code: 'ABCD1234',
  roomCode: 'warm-room',
  roomTypeName: 'warm-room-type',
  status: 'in-house',
  checkIn: '2026-10-21T07:00:00Z',
  checkOut: '2026-10-23T05:00:00Z',
  overdue: false,
  guests: [
    { id: 'identity', fullName: 'warm-private-guest', ageGroup: 'ADULT', isPrimary: true, erased: false },
    { id: 'companion', fullName: 'warm-companion', ageGroup: 'ADULT', isPrimary: false, erased: false },
  ],
};
const everyGrant = [
  'reservation.reservation.read',
  'reservation.reservation.update',
  'booking.stay.check_in',
  'booking.stay.check_out',
  'property.room.read',
  'guest.identity.read',
  'guest.guest.update',
  'reservation.qr.generate',
  'billing.folio.read',
  'billing.payment.create',
  'inventory.service_order.read',
  'inventory.service_order.create',
];
const access = (permissionCodes: string[]): MyAccess => ({
  type: 'STAFF',
  id: 'staff',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes: [],
  permissionCodes,
  delegatablePermissionCodes: [],
});
const dependencies = {
  client: {} as HttpClient,
  queryClient: new QueryClient(),
  sessionScope: 'session',
  getScope: () => 'session',
  accommodationId: 'hotel',
};
const render = (grants = everyGrant) => {
  state.cursor = 0;
  return nodes(
    StayDetailPage({
      dependencies,
      reservationId: stay.id,
      access: access(grants),
      timeZone: 'Asia/Ho_Chi_Minh',
      onNavigationState: vi.fn(),
    }),
  );
};
const text = (tree: Node[]) =>
  tree
    .filter((node) => node.type === 'Text')
    .map((node) => [node.props.children].flat().join(''))
    .join(' | ');
const buttons = (tree: Node[]) =>
  tree
    .filter((node) => node.type === 'Button')
    .map((node) => [node.props.children].flat().filter((child) => typeof child === 'string'));

beforeEach(() => {
  state.hooks = [];
  state.detail = stay;
  state.error = null;
});

it('renders the view-only layout', () => {
  const tree = render();
  expect(state.input).toMatchObject({ reservationId: 'reservation' });
  const shown = text(tree);
  for (const part of ['Phòng warm-room', 'Đang ở', 'warm-room-type', 'ABCD1234', '2026-10-21 ·', '07:00', '2 đêm'])
    expect(shown).toContain(part);
  expect(shown).toContain('Khách lưu trú (2)');
  expect(tree.find((node) => node.type === 'StayOccupants')?.props.occupants).toBe(stay.guests);
  expect(buttons(tree)).toEqual([['Hiển thị mã QR']]);
});

it('opens the guest QR in a modal over the detail', () => {
  const tree = render();
  expect(tree.some((node) => node.type === 'ContentDialog')).toBe(false);
  (tree.find((node) => node.type === 'Button')?.props.onPress as () => void)();
  const dialog = render().find((node) => node.type === 'ContentDialog');
  expect(dialog?.props.title).toBe('Mã QR dịch vụ');
  const receipt = nodes(dialog?.props.children).find((node) => node.type === 'StayReceipt');
  // The compact modal shows the room line and QR; the guest list stays on the detail behind it.
  expect(receipt?.props.appearance).toBe('compact');
  expect(receipt?.props.room).toMatchObject({
    reservationId: 'reservation',
    roomCode: 'warm-room',
    stayCode: 'ABCD1234',
    occupants: [],
  });
});

it('hides the guest list without guest.identity.read and the QR without reservation.qr.generate', () => {
  const tree = render(['reservation.reservation.read']);
  expect(text(tree)).toContain('Phòng warm-room');
  expect(text(tree)).not.toContain('Khách lưu trú');
  expect(tree.some((node) => node.type === 'StayOccupants')).toBe(false);
  expect(buttons(tree)).toEqual([]);
});

it('says so when no guest is recorded for the stay', () => {
  state.detail = { ...stay, guests: [] };
  const tree = render();
  expect(text(tree)).toContain('Khách lưu trú (0)');
  expect(text(tree)).toContain('Chưa có khách được ghi nhận cho lưu trú này.');
  expect(tree.some((node) => node.type === 'StayOccupants')).toBe(false);
});

it('offers no QR for a stay that has ended', () => {
  state.detail = { ...stay, status: 'checked-out' };
  const tree = render();
  expect(text(tree)).toContain('Đã trả phòng');
  expect(buttons(tree)).toEqual([]);
});

it('keeps readable stay information on a transient failure without offering the QR', () => {
  state.error = new ApiRequestError({ kind: 'http', status: 503, message: 'Temporarily unavailable' });
  const tree = render();
  expect(text(tree)).toContain('Phòng warm-room');
  expect(buttons(tree)).toEqual([]);
});

it('renders nothing of the stay when its read is denied', () => {
  state.detail = undefined;
  state.error = new ApiRequestError({ kind: 'http', status: 404, message: 'Missing' });
  const tree = render();
  for (const hidden of ['warm-private-guest', 'warm-room', 'warm-room-type']) expect(text(tree)).not.toContain(hidden);
  expect(tree.some((node) => node.type === 'StayReceipt')).toBe(false);
});

it('opens the selected person document view with independently gated correction permission after checkout too', () => {
  state.detail = { ...stay, status: 'checked-out' };
  const tree = render(['reservation.reservation.read', 'guest.identity.read']);
  const occupants = tree.find((node) => node.type === 'StayOccupants');
  (occupants?.props.onViewDocuments as (id: string) => void)('companion');
  const dialog = render(['reservation.reservation.read', 'guest.identity.read']).find(
    (node) => node.type === 'GuestIdentityDialog',
  );
  expect(dialog?.props.identityId).toBe('companion');
  expect(dialog?.props.canEdit).toBe(false);
  (dialog?.props.onClose as () => void)();
  expect(render().some((node) => node.type === 'GuestIdentityDialog')).toBe(false);
});

import { beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { MyAccess } from '@repo/entities/access';
import type { HttpClient } from '@repo/shared/api';

type Query = { queryKey: readonly unknown[]; enabled?: boolean };
const state = vi.hoisted(() => ({ queries: [] as Query[], warm: false, booked: false }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, vi.fn()],
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: Query) => {
    state.queries.push(query);
    const data =
      query.queryKey[0] === 'booking'
        ? {
            rooms: state.booked
              ? [
                  {
                    roomId: 'room',
                    segments: [
                      {
                        bookingId: 'booking',
                        bookingRoomId: 'booking-room',
                        status: 'CONFIRMED',
                        roomStatus: 'PENDING',
                        checkIn: new Date(Date.now() - 86400000).toISOString(),
                        checkOut: new Date(Date.now() + 86400000).toISOString(),
                      },
                    ],
                  },
                ]
              : [],
          }
        : !state.warm
          ? undefined
          : query.queryKey[0] === 'reservation'
            ? {
                timeZone: 'Asia/Ho_Chi_Minh',
                items: [
                  {
                    id: 'reservation',
                    code: 'WARM1234',
                    roomId: 'room',
                    roomCode: 'warm-room',
                    roomTypeName: 'warm-type',
                    status: 'IN_HOUSE',
                    checkIn: '2026-10-22T07:00:00Z',
                    checkOut: '2026-10-25T05:00:00Z',
                    occupants: [{ isPrimary: true, fullName: 'warm-private-guest' }],
                  },
                ],
              }
            : [{ id: 'room', code: 'warm-room', name: 'warm-catalog-name' }];
    // Disabled observers may still expose warm data; their pending flag must not block independent receiving.
    return { data, error: null, isPending: !state.warm, isLoading: false, refetch: vi.fn() };
  },
}));
vi.mock('@di/ui', () => ({
  uiNamespace: 'di-ui',
  uiCatalogs: {},
  ...Object.fromEntries(
    ['Bed', 'Button', 'Input', 'OnboardingAnchor', 'SearchFilterBar', 'SelectField', 'Text', 'XStack', 'YStack'].map(
      (name) => [name, name],
    ),
  ),
}));
vi.mock('@di/ui/option-dialog.web', () => ({ FilterDialog: 'FilterDialog' }));
vi.mock('@di/ui/resource-grid.web', () => ({ ResourceGrid: 'ResourceGrid' }));
vi.mock('@/shared/lib', async () => ({
  ...(await import('../../../shared/lib')),
  formatStayTime: String,
  roomStatusLabel: String,
  translateMessage: (message: { key: string }) => message.key,
  translateUi: (key: string) => key,
}));
vi.mock('@/widgets/operation-feedback', () => ({ QueryFeedback: 'QueryFeedback' }));

import { ManagedStaysPage } from './managed-stays-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const access = (...permissionCodes: string[]): MyAccess => ({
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
  accommodationId: 'hotel',
};
const receive = vi.fn();
const open = vi.fn();
const booked = vi.fn();
const render = (grants: MyAccess) =>
  nodes(
    ManagedStaysPage({
      dependencies,
      access: grants,
      timeZone: 'Asia/Ho_Chi_Minh',
      onOpen: open,
      onReceive: receive,
      onBooked: booked,
    }),
  );

beforeEach(() => {
  state.queries = [];
  state.warm = false;
  state.booked = false;
  booked.mockReset();
  receive.mockReset();
  open.mockReset();
});

it.each([false, true])('keeps receiving reachable without room or reservation reads (warm cache: %s)', (warm) => {
  state.warm = warm;
  const tree = render(access('booking.stay.check_in', 'guest.group.read'));
  expect(state.queries).toHaveLength(6);
  expect(state.queries.every((query) => query.enabled === false)).toBe(true);
  expect(tree.some((node) => node.type === 'ResourceGrid' || node.type === 'QueryFeedback')).toBe(false);
  expect(JSON.stringify(tree)).not.toContain('warm-private-guest');
  expect(JSON.stringify(tree)).not.toContain('warm-room');
  const button = tree.find((node) => node.type === 'Button' && node.props.children === 'Nhận khách');
  expect(button).toBeDefined();
  expect(button?.props.disabled).not.toBe(true);
  (button?.props.onPress as () => void)();
  expect(receive).toHaveBeenCalledExactlyOnceWith();
});

it('reads admitted stays independently from catalog grants and retains the receiving action', () => {
  state.warm = true;
  const tree = render(access('booking.stay.check_in', 'guest.group.read', 'reservation.reservation.read'));
  const enabled = state.queries.filter((query) => query.enabled !== false);
  expect(enabled).toHaveLength(1);
  expect(enabled[0]?.queryKey[0]).toBe('reservation');
  const grid = tree.find((node) => node.type === 'ResourceGrid');
  expect(grid).toBeDefined();
  expect(grid?.props.items).toMatchObject([{ id: 'reservation', title: 'warm-room' }]);
  expect(grid?.props.cardSize).toBe('small');
  expect(grid?.props.cardFields).toEqual(['subtitle', 'status', 'period']);
  expect(grid?.props.items).toMatchObject([
    {
      subtitle: 'warm-type',
      status: { label: 'Đang ở' },
      period: { start: '22/10', end: '25/10' },
    },
  ]);
  expect(JSON.stringify(grid?.props.items)).not.toContain('warm-private-guest');
  expect(tree.some((node) => node.type === 'Button' && node.props.children === 'Nhận khách')).toBe(true);
});

it.each([
  ['stay', ['reservation.reservation.read']],
  ['occupied room', ['reservation.reservation.read', 'property.room.read']],
])('opens the view-only stay detail from a %s card', (_, grants) => {
  state.warm = true;
  const tree = render(access(...grants));
  const items = tree.find((node) => node.type === 'ResourceGrid')?.props.items as { onPress?: () => void }[];
  expect(items).toHaveLength(1);
  items[0]?.onPress?.();
  expect(open).toHaveBeenCalledExactlyOnceWith('reservation');
});

it('opens the exact pending booking room from its booked card, and an admitted stay takes precedence', () => {
  state.warm = true;
  state.booked = true;
  const tree = render(access('property.room.read', 'booking.booking.read'));
  const items = tree.find((node) => node.type === 'ResourceGrid')?.props.items as {
    status: { label: string };
    onPress: () => void;
  }[];
  expect(items[0]?.status.label).toBe('Đã đặt');
  items[0]?.onPress();
  expect(booked).toHaveBeenCalledExactlyOnceWith('booking', 'booking-room');
  expect(receive).not.toHaveBeenCalled();
  const occupied = render(access('property.room.read', 'booking.booking.read', 'reservation.reservation.read'));
  const occupiedItems = occupied.find((node) => node.type === 'ResourceGrid')?.props.items as {
    status: { label: string };
    onPress: () => void;
  }[];
  expect(occupiedItems[0]?.status.label).not.toBe('Đã đặt');
  occupiedItems[0]?.onPress();
  expect(open).toHaveBeenCalledExactlyOnceWith('reservation');
});

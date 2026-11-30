import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyAccess } from '@repo/entities/access';
import type { SendMessageDependencies } from '@repo/features/send-message';
const state = vi.hoisted(() => ({
  bookingId: 'booking' as string | null,
  activeBooking: false,
  pendingOrigin: false,
  roomMapped: true,
  administrator: false,
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useCallback: (fn: unknown) => fn,
  useRef: (value: unknown) => ({ current: value }),
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: ({ queryKey: key }: { queryKey: string[] }) => {
    const origin = key[0] === 'booking' && key[3] === 'checkout' && key[4] === 'booking';
    const pending = origin && state.pendingOrigin;
    const data =
      key[0] === 'reservation' && key[3] === 'management'
        ? { id: 'reservation', bookingId: state.bookingId, roomCode: '108', occupants: [] }
        : key[0] === 'reservation' && key[3] === 'checkout'
          ? { initiatedAt: '2026-10-24T15:24:00Z', progress: { inspectionRequired: true, finalizedAt: null } }
          : origin
            ? { checkout: state.activeBooking ? { initiatedAt: '2026-10-24T15:24:00Z', finalizedAt: null } : null }
            : key[0] === 'booking' && key[3] === 'detail' && key[4] === 'booking'
              ? { rooms: state.roomMapped ? [{ id: 'booking-room', reservationId: 'reservation' }] : [] }
              : undefined;
    return {
      data: pending ? undefined : data,
      isPending: pending,
      isSuccess: !pending,
      isError: false,
      refetch: vi.fn(),
    };
  },
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    ['Button', 'Badge', 'Check', 'Clock', 'CompactChatAvatar', 'SuccessMark', 'Text', 'XStack', 'YStack'].map(
      (name) => [name, name],
    ),
  ),
);
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: 'ProgressSteps' }));
vi.mock('@repo/entities/access', () => ({
  hasPermission: () => true,
  isTenantAdministrator: () => state.administrator,
}));
vi.mock('@/shared/lib', () => ({
  translateUi: (key: string) => key,
  readableQueryData: (query: { data: unknown }) => query.data,
  formatStayTime: (value: string) => value,
}));
vi.mock('@/widgets/operation-feedback', () => ({ QueryFeedback: 'QueryFeedback' }));
vi.mock('./checkout-chat', () => ({ CheckoutChat: 'CheckoutChat' }));
import { CheckoutProgressPage } from './checkout-progress-page';
type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
function nodes(value: unknown): Node[] {
  return Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
}
function chat(isStaff = true) {
  return nodes(
    CheckoutProgressPage({
      dependencies: { client: {}, sessionScope: 'staff', accommodationId: 'hotel' } as Omit<
        SendMessageDependencies,
        'channelId'
      >,
      id: 'reservation',
      native: true,
      access: {} as MyAccess,
      timeZone: 'Asia/Ho_Chi_Minh',
      actorId: 'staff',
      isStaff,
      onNavigationState: vi.fn(),
    }),
  ).find((node) => node.type === 'CheckoutChat');
}
beforeEach(() => {
  state.bookingId = 'booking';
  state.activeBooking = false;
  state.pendingOrigin = false;
  state.roomMapped = true;
  state.administrator = false;
});
describe('checkout conversation origin and actor', () => {
  it('keeps a booking-linked reservation on its own endpoint when there is no active booking checkout', () => {
    expect(chat()?.props.target).toEqual({ kind: 'reservation', reservationId: 'reservation' });
  });
  it('uses the mapped booking room ID rather than assuming it equals the reservation ID', () => {
    state.activeBooking = true;
    expect(chat()?.props.target).toEqual({ kind: 'booking', bookingId: 'booking', bookingRoomId: 'booking-room' });
  });
  it('does not offer a native claim while the linked booking origin remains unknown', () => {
    state.pendingOrigin = true;
    expect(chat()).toBeUndefined();
  });
  it('never fabricates a booking room ID when the server mapping is missing', () => {
    state.activeBooking = true;
    state.roomMapped = false;
    expect(chat()).toBeUndefined();
  });
  it('does not mount the checkout conversation for an identity that is neither staff nor a hotel administrator', () => {
    expect(chat(false)).toBeUndefined();
  });
  it("lets the hotel's Owner read and answer the conversation but never claim it", () => {
    state.administrator = true;
    expect(chat(false)?.props).toMatchObject({ administrator: true, canClaim: false });
  });
  it('offers the claim only to staff', () => {
    expect(chat()?.props.canClaim).toBe(true);
  });
});

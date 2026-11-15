import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import type { SendMessageDependencies } from '@repo/features/send-message';

const state = vi.hoisted(() => ({
  chat: null as null | { channelId: string; receptionist: { id: string; name: string }; readOnly: boolean },
  queries: [] as { queryKey: unknown; enabled: boolean }[],
  claims: [] as (() => Promise<unknown>)[],
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useCallback: (fn: unknown) => fn,
  useEffect: () => undefined,
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => new QueryClient(),
  useQuery: (options: { queryKey: unknown; enabled: boolean }) => {
    state.queries.push(options);
    return { isSuccess: true, isPending: false, isError: false, data: state.chat, refetch: vi.fn() };
  },
  useMutation: (options: { mutationFn: () => Promise<unknown> }) => {
    const mutate = () => options.mutationFn();
    state.claims.push(mutate);
    return { mutate, isPending: false, isError: false };
  },
}));
vi.mock('@di/ui', () => Object.fromEntries(['Button', 'Text', 'ToastNotice', 'YStack'].map((name) => [name, name])));
vi.mock('@/widgets/channel-chat', () => ({ ChannelChat: 'ChannelChat' }));
vi.mock('@/widgets/operation-feedback', () => ({ QueryFeedback: 'QueryFeedback' }));
vi.mock('@/shared/lib', () => ({ translateUi: (key: string, name?: string) => key.replace('{0}', name ?? '') }));
import { CheckoutChat, type CheckoutChatTarget } from './checkout-chat';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
function nodes(value: unknown): Node[] {
  return Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
}
const request = vi.fn(async (...args: [RequestInfo | URL, RequestInit?]) => {
  void args;
  return Response.json({
    channelId: '0809819f-f86e-4d32-9a53-95e4914d310d',
    receptionist: { id: 'staff', name: 'Thư' },
    readOnly: false,
  });
});
function render(target: CheckoutChatTarget, overrides: Partial<Parameters<typeof CheckoutChat>[0]> = {}) {
  const queryClient = new QueryClient();
  const dependencies: Omit<SendMessageDependencies, 'channelId'> = {
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher: request }),
    queryClient,
    sessionScope: 'staff-session',
    accommodationId: 'hotel',
    multipart: {} as SendMessageDependencies['multipart'],
  };
  return nodes(
    CheckoutChat({
      dependencies,
      target,
      actorId: 'staff',
      administrator: false,
      canClaim: true,
      canSend: true,
      active: true,
      label: 'Checkout',
      onNavigationState: vi.fn(),
      ...overrides,
    }),
  );
}
beforeEach(() => {
  state.chat = null;
  state.queries = [];
  state.claims = [];
  request.mockClear();
});
describe('checkout conversation entry', () => {
  it('requires an explicit click and claims the reservation endpoint for native checkout', async () => {
    const output = render({ kind: 'reservation', reservationId: 'stay' });
    expect(request).not.toHaveBeenCalled();
    expect(state.queries.map((query) => query.enabled)).toEqual([true, false]);
    await (output.find((node) => node.type === 'Button')!.props.onPress as () => Promise<unknown>)();
    expect(request.mock.calls[0]?.[0]).toBe(
      'https://api.test/api/booking/accommodations/hotel/reservations/stay/checkout-chat/claim',
    );
  });
  it('claims the exact booking room endpoint for a booking workflow', async () => {
    const output = render({ kind: 'booking', bookingId: 'booking', bookingRoomId: 'room' });
    expect(state.queries.map((query) => query.enabled)).toEqual([false, true]);
    await (output.find((node) => node.type === 'Button')!.props.onPress as () => Promise<unknown>)();
    expect(request.mock.calls[0]?.[0]).toBe(
      'https://api.test/api/booking/accommodations/hotel/bookings/booking/rooms/room/checkout-chat/claim',
    );
  });
  it('does not offer a claim without permission or after checkout ends', () => {
    for (const override of [{ canClaim: false }, { active: false }]) {
      expect(
        render({ kind: 'reservation', reservationId: 'stay' }, override).some((node) => node.type === 'Button'),
      ).toBe(false);
    }
  });
  it('does not open or take over another receptionist conversation', () => {
    state.chat = { channelId: 'channel', receptionist: { id: 'other', name: 'Lan' }, readOnly: false };
    const output = render({ kind: 'reservation', reservationId: 'stay' });
    expect(output.some((node) => node.type === 'Button' || node.type === 'ChannelChat')).toBe(false);
    expect(JSON.stringify(output)).toContain('Lan');
  });
  it("lets the hotel's administrators read and answer another receptionist's conversation", () => {
    state.chat = { channelId: 'channel', receptionist: { id: 'other', name: 'Lan' }, readOnly: false };
    const target = { kind: 'reservation' as const, reservationId: 'stay' };
    expect(render(target, { administrator: true }).find((node) => node.type === 'ChannelChat')?.props).toMatchObject({
      canSend: true,
      managedMembership: true,
    });
    expect(render(target, { administrator: true }).some((node) => node.type === 'Button')).toBe(false);
  });
  it('uses managed membership and disables sending for archived or unpermitted conversations', () => {
    state.chat = { channelId: 'channel', receptionist: { id: 'staff', name: 'Thư' }, readOnly: false };
    const target = { kind: 'reservation' as const, reservationId: 'stay' };
    expect(render(target).find((node) => node.type === 'ChannelChat')?.props).toMatchObject({
      canSend: true,
      managedMembership: true,
    });
    expect(render(target, { canSend: false }).find((node) => node.type === 'ChannelChat')?.props.canSend).toBe(false);
    state.chat.readOnly = true;
    expect(render(target).find((node) => node.type === 'ChannelChat')?.props.canSend).toBe(false);
  });
});

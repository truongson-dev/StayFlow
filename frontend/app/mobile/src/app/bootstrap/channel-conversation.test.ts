import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  effects: [] as (() => void)[],
  attempted: { current: null as number | null },
  mutate: vi.fn(),
  pending: false,
  channel: { isSuccess: true, data: { active: true } },
  membership: {
    isSuccess: true,
    isError: false,
    error: null as Error | null,
    data: { joined: false },
    dataUpdatedAt: 1,
  },
  join: { isError: false, error: null as Error | null },
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useEffect: (effect: () => void) => state.effects.push(effect),
  useRef: () => state.attempted,
  useState: () => [true, vi.fn()],
}));
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: { kind: string }) =>
    options.kind === 'channel' ? state.channel : options.kind === 'latest' ? { data: undefined } : state.membership,
  useMutation: () => ({ mutate: state.mutate, isPending: state.pending, ...state.join }),
}));
vi.mock('@repo/entities/conversation', () => ({
  channelQueryOptions: () => ({ kind: 'channel' }),
  channelMembershipQueryOptions: () => ({ kind: 'membership' }),
  latestMessagesQueryOptions: () => ({ kind: 'latest' }),
}));
vi.mock('@repo/features/read-notification', () => ({ useReadChannelNotifications: vi.fn() }));
vi.mock('@repo/features/manage-channel-membership', () => ({ joinChannelMutationOptions: () => ({}) }));
vi.mock('@di/ui', () => ({ Stack: 'Stack', Text: 'Text', ToastNotice: 'ToastNotice' }));
vi.mock('../../pages/channels', () => ({ ChannelPage: 'ChannelPage' }));
vi.mock('../../shared/lib', async () => ({
  ...(await vi.importActual<object>('../../shared/lib/app-state')),
  useMobileText: () => ({ t: (key: string) => key }),
}));
import { ChannelConversation } from './channel-conversation';
const props = {
  dependencies: { client: {}, queryClient: {}, sessionScope: 's', accommodationId: 'h', channelId: 'c' },
} as unknown as Parameters<typeof ChannelConversation>[0];
function enter(overrides = {}) {
  state.effects = [];
  ChannelConversation({ ...props, ...overrides });
  state.effects.at(-1)!();
}
beforeEach(() => {
  vi.clearAllMocks();
  state.attempted.current = null;
  state.pending = false;
  state.channel.data.active = true;
  state.membership.data.joined = false;
  state.membership.dataUpdatedAt = 1;
  state.membership.isSuccess = true;
  state.membership.isError = false;
  state.membership.error = null;
  state.join.isError = false;
  state.join.error = null;
});
it('automatically joins once on entry and does not repeat during rerenders', () => {
  enter();
  enter();
  expect(state.mutate).toHaveBeenCalledOnce();
});
it('does not join existing memberships, archived channels, owner entries or unresolved membership reads', () => {
  state.membership.data.joined = true;
  enter();
  state.membership.data.joined = false;
  state.channel.data.active = false;
  enter();
  state.channel.data.active = true;
  enter({ receiveNotifications: false });
  state.membership.isSuccess = false;
  enter();
  expect(state.mutate).not.toHaveBeenCalled();
});
it('retries only after fresh membership reconciliation and never overlaps a pending join', () => {
  enter();
  state.membership.dataUpdatedAt = 2;
  state.pending = true;
  enter();
  expect(state.mutate).toHaveBeenCalledOnce();
  state.pending = false;
  enter();
  expect(state.mutate).toHaveBeenCalledTimes(2);
  state.membership.data.joined = true;
  state.membership.dataUpdatedAt = 3;
  enter();
  expect(state.mutate).toHaveBeenCalledTimes(2);
});

type Node = { type: unknown; props: { eventKey?: unknown; children?: Node | Node[] } };
/** The notice the screen raises for a failed membership read or join, if any. */
function notice() {
  const root = ChannelConversation(props) as unknown as Node;
  return [root.props.children].flat().find((child) => child?.type === 'ToastNotice');
}
it('reports a failed membership read or join as that failure, so a notice the user closed is not raised again for it', () => {
  const read = new Error('membership');
  state.membership.isError = true;
  state.membership.error = read;
  expect(notice()?.props.eventKey).toBe(read);
  const join = new Error('join');
  state.membership.isError = false;
  state.membership.error = null;
  state.join.isError = true;
  state.join.error = join;
  expect(notice()?.props.eventKey).toBe(join);
});
it('raises no notice while the membership read and the join both work', () => {
  expect(notice()).toBeUndefined();
});

it('holds membership writes during a resume check and enrolls once verification returns', () => {
  enter({ writesEnabled: false });
  expect(state.mutate).not.toHaveBeenCalled();
  enter({ writesEnabled: true });
  expect(state.mutate).toHaveBeenCalledOnce();
});

vi.mock('../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

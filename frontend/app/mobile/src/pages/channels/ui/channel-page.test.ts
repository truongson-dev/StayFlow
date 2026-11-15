import type * as ReactModule from 'react';
import type * as ConversationModule from '@repo/entities/conversation';
import type * as SendMessageModule from '@repo/features/send-message';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  channel: {
    taskId: null as string | null,
    checkoutReservationId: null as string | null,
    active: true,
    voiceOpen: true,
    name: 'Lễ tân',
  },
  phase: 'idle',
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: vi.fn(),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  useMemo: (factory: () => unknown) => factory(),
}));
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: vi.fn() },
  Pressable: 'Pressable',
  RefreshControl: 'RefreshControl',
  ScrollView: 'ScrollView',
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: state.channel,
    error: null,
    isSuccess: true,
    isError: false,
    isPending: false,
    isLoading: false,
    isRefetching: false,
    refetch: vi.fn(),
  }),
  useMutation: () => ({ isPending: false, isError: false, error: null, mutate: vi.fn(), reset: vi.fn() }),
}));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'ToastNotice',
      'LoadFailedState',
      'EmptyState',
      'MessageSquareText',
      'Button',
      'Card',
      'CompactChatMessage',
      'CompactChatBubble',
      'CompactChatDate',
      'MobileChatText',
      'MobileChatComposer',
      'LoadingSkeleton',
      'Stack',
      'Text',
      'XStack',
      'MobileSubHeader',
      'MediaSourceActions',
    ].map((name) => [name, name]),
  ),
  useApplicationColor: () => '#fff',
  mobileChatLayout: { gutter: 14, messageGap: 8 },
}));
vi.mock('@di/ui/option-dialog.native', () => ({
  ContentDialog: 'ContentDialog',
  useDialogChoice: () => ({
    open: vi.fn(),
    choose: vi.fn(),
    dialog: { visible: false, onClose: vi.fn(), onDismissed: vi.fn() },
  }),
}));
vi.mock('@di/ui/video-attachment.native', () => ({ VideoAttachment: 'VideoAttachment' }));
vi.mock('@repo/entities/conversation', async (importOriginal) => ({
  ...(await importOriginal<typeof ConversationModule>()),
  getMessageSenderLabel: vi.fn(),
  targetMessageQueryOptions: () => ({}),
  channelQueryOptions: () => ({}),
  messageAttachmentPath: vi.fn(),
  latestMessagesQueryOptions: () => ({}),
  messagesQueryOptions: () => ({}),
}));
vi.mock('@repo/features/send-message', async (importOriginal) => ({
  ...(await importOriginal<typeof SendMessageModule>()),
  sendMessageMutationOptions: () => ({ text: {}, media: {} }),
}));
vi.mock('@repo/features/edit-message', () => ({ editMessageMutationOptions: () => ({}) }));
vi.mock('@repo/features/control-voice-channel', () => ({ voiceControlMutationOptions: () => ({ open: {} }) }));
vi.mock('@repo/entities/voice-session', () => ({ voiceParticipantsQueryOptions: () => ({}) }));
vi.mock('../../../widgets/voice-controls', () => ({
  VoiceControls: 'VoiceControls',
  VoiceJoiningNotice: 'VoiceJoiningNotice',
}));
vi.mock('../../../widgets/attachment-image', () => ({ AttachmentImage: 'AttachmentImage' }));
vi.mock('../../../shared/lib', async () => ({
  ...(await vi.importActual<object>('../../../shared/lib/app-state')),
  useMobileText: () => ({
    t: (key: string) => key,
    errorText: (error: unknown) => `error: ${(error as Error).message}`,
    formatDate: String,
    formatClock: String,
    formatDateTime: String,
    hotelDay: String,
  }),
}));
import { ChannelPage } from './channel-page';

type Element = { type: unknown; props: Record<string, unknown> };
function all(node: ReactNode | unknown, type: string): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, type));
  if (typeof node !== 'object' || node === null) return [];
  const element = node as Element;
  return [...(element.type === type ? [element] : []), ...all(element.props?.children, type)];
}
const textOf = (node: ReactNode | unknown): string => {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object' && node !== null) return textOf((node as Element).props?.children);
  return '';
};

const voice = {
  store: { subscribe: vi.fn(), getState: () => ({ phase: state.phase, transmitting: false }) },
} as unknown as NonNullable<Parameters<typeof ChannelPage>[0]['voice']>;
const props = {
  dependencies: { client: {}, sessionScope: 's', accommodationId: 'a', channelId: 'c', queryClient: {} },
  staffId: 'staff',
  canSend: true,
  canEdit: true,
  canVoice: true,
  onPickMedia: vi.fn(),
  apiBaseUrl: 'https://api.test',
  imageHeaders: {},
} as unknown as Parameters<typeof ChannelPage>[0];
const render = (overrides: Partial<typeof props> = {}) => ChannelPage({ ...props, ...overrides }) as unknown as Element;

beforeEach(() => {
  state.channel = { taskId: null, checkoutReservationId: null, active: true, voiceOpen: true, name: 'Lễ tân' };
  state.phase = 'idle';
});

describe('a channel whose voice resources could not be restored', () => {
  const failure = new Error('Offline');

  it('says why there is no header, with the way to ask again and to go back', () => {
    const onRetryVoice = vi.fn();
    const onBack = vi.fn();
    const page = render({ voiceError: failure, onRetryVoice, onBack });
    expect(all(page, 'VoiceControls')).toHaveLength(0);
    expect(all(page, 'MobileSubHeader').map((header) => header.props.onBack)).toEqual([onBack]);
    const notices = all(page, 'ToastNotice');
    expect(notices).toHaveLength(1);
    expect(notices[0]?.props.tone).toBe('error');
    expect(notices[0]?.props.eventKey).toBe(failure);
    expect(textOf(notices[0])).toBe('error: Offline');
    const action = notices[0]?.props.action as { label: string; onPress: () => void };
    expect(action.label).toBe('Thử lại');
    action.onPress();
    expect(onRetryVoice).toHaveBeenCalledOnce();
  });

  it('offers no retry when the screen has none to give, and still tells what happened', () => {
    const page = render({ voiceError: failure });
    const [notice] = all(page, 'ToastNotice');
    expect(notice?.props.action).toBeUndefined();
    expect(textOf(notice)).toBe('error: Offline');
    expect(all(page, 'MobileSubHeader')).toHaveLength(0);
  });

  it('is not shown when the voice is there, or nothing failed', () => {
    expect(all(render({ voice, voiceError: failure }), 'ToastNotice')).toHaveLength(0);
    expect(all(render({ voice, voiceError: failure }), 'VoiceControls')).toHaveLength(1);
    expect(all(render({ onRetryVoice: vi.fn() }), 'ToastNotice')).toHaveLength(0);
  });

  it('belongs to the internal channel only, never to a task chat or a checkout chat', () => {
    expect(all(render({ voiceError: failure, taskConversation: true }), 'ToastNotice')).toHaveLength(0);
    state.channel = { ...state.channel, taskId: 'task' };
    expect(all(render({ voiceError: failure }), 'ToastNotice')).toHaveLength(0);
    state.channel = { ...state.channel, taskId: null, checkoutReservationId: 'reservation' };
    expect(all(render({ voiceError: failure }), 'ToastNotice')).toHaveLength(0);
  });
});

describe('while the walkie-talkie is being joined', () => {
  it('shows the joining notice in the conversation while the connection is being made', () => {
    state.phase = 'joining';
    expect(all(render({ voice }), 'VoiceJoiningNotice')).toHaveLength(1);
  });

  // The permission sheet is waiting for the user, not for a connection: nothing is being joined yet.
  it.each(['idle', 'permission', 'connected', 'reconnecting', 'standby', 'leaving'])(
    'shows no joining notice while %s',
    (phase) => {
      state.phase = phase;
      expect(all(render({ voice }), 'VoiceJoiningNotice')).toHaveLength(0);
    },
  );

  it('shows none for a channel without voice resources', () => {
    expect(all(render(), 'VoiceJoiningNotice')).toHaveLength(0);
  });
});

describe('checkout conversation header', () => {
  it.each([false, true])('shows one title and Back without voice controls (voice resources: %s)', (hasVoice) => {
    state.channel = { ...state.channel, checkoutReservationId: 'reservation', name: 'Trả phòng 101' };
    const onBack = vi.fn();
    const page = render({ onBack, voice: hasVoice ? voice : undefined });
    const headers = all(page, 'MobileSubHeader');
    expect(headers).toHaveLength(1);
    expect(headers[0]?.props.title).toBe('Trả phòng 101');
    expect(headers[0]?.props.onBack).toBe(onBack);
    expect(all(page, 'VoiceControls')).toHaveLength(0);
  });

  it('leaves the task conversation header to its parent', () => {
    state.channel = { ...state.channel, taskId: 'task' };
    const page = render({ taskConversation: true, onBack: vi.fn(), voice });
    expect(all(page, 'MobileSubHeader')).toHaveLength(0);
    expect(all(page, 'VoiceControls')).toHaveLength(0);
  });
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

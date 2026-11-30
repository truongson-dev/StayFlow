import type * as ReactModule from 'react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  effects: [] as (() => unknown)[],
  cleanups: [] as (() => void)[],
  /** The options each `useMutation` of the last render was given, in the order the component calls them. */
  mutations: [] as { mutationFn: (...args: unknown[]) => unknown; onSuccess?: () => void }[],
  refs: [] as { current: unknown }[],
  refIndex: 0,
  phase: 'idle',
  ended: false,
  endedEvent: {},
  join: { mutate: vi.fn(), isPending: false, error: null as unknown },
  leave: { mutate: vi.fn(), isPending: false, error: null as unknown },
  request: { mutate: vi.fn(), isPending: false, error: null as unknown, variables: undefined as unknown },
  skip: { mutate: vi.fn(), isPending: false, error: null as unknown, variables: undefined as unknown },
  voice: {
    join: vi.fn(),
    joinOnOpen: vi.fn(),
    leave: vi.fn(),
    cancelPermissions: vi.fn(),
    requestPermission: vi.fn(),
    skipPermission: vi.fn(),
    store: {
      subscribe: vi.fn(),
      getState: () => ({ phase: state.phase, transmitting: false, ended: state.ended, endedEvent: state.endedEvent }),
    },
    permissions: {
      subscribe: vi.fn(),
      getState: () => ({ rows: [{ permission: 'microphone', status: 'denied', required: true, asked: false }] }),
    },
  },
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useEffect: (effect: () => unknown) => state.effects.push(effect),
  useRef: (initial: unknown) => ((state.refs[state.refIndex] ??= { current: initial }), state.refs[state.refIndex++]),
  useState: (initial: unknown) => [initial, vi.fn()],
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));
vi.mock('@tanstack/react-query', () => ({
  // The component asks for its join, permission, leave and skip mutations, in that order.
  useMutation: (options: (typeof state.mutations)[number]) => {
    state.mutations.push(options);
    return [state.join, state.request, state.leave, state.skip][state.mutations.length - 1];
  },
}));
vi.mock('@di/ui', () => ({
  ToastNotice: 'ToastNotice',
  Button: 'Button',
  ScrollView: 'ScrollView',
  Stack: 'Stack',
  Text: 'Text',
  XStack: 'XStack',
  MobileChatHeader: 'MobileChatHeader',
  ChevronDown: 'ChevronDown',
  ChevronRight: 'ChevronRight',
  Users: 'Users',
  LogOut: 'LogOut',
  Spinner: 'Spinner',
  SvgAsset: 'SvgAsset',
  mobileRadioOnPrimaryAsset: {},
}));
vi.mock('../../../shared/lib', () => ({ useMobileText: () => ({ t: (key: string) => key, errorText: String }) }));
vi.mock('./voice-permission-sheet', () => ({ VoicePermissionSheet: 'VoicePermissionSheet' }));
import { VoiceControls } from './voice-controls';

type Element = { type: unknown; props: Record<string, unknown> };
const props = {
  voice: state.voice,
  channelName: 'Lễ tân',
  enabled: true,
} as unknown as Parameters<typeof VoiceControls>[0];
/** One render of the component, followed by the effects React would run after it. */
function render(overrides: Partial<typeof props> = {}) {
  state.refIndex = 0;
  state.effects = [];
  state.mutations = [];
  const element = VoiceControls({ ...props, ...overrides }) as unknown as Element;
  state.cleanups = state.effects
    .map((effect) => effect())
    .filter((cleanup): cleanup is () => void => typeof cleanup === 'function');
  return element;
}
function findAll(node: ReactNode | unknown, type: string): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, type));
  if (typeof node !== 'object' || node === null) return [];
  const element = node as Element;
  return [...(element.type === type ? [element] : []), ...findAll(element.props?.children, type)];
}
function find(node: ReactNode | unknown, type: string): Element | undefined {
  if (Array.isArray(node)) return node.map((child) => find(child, type)).find(Boolean);
  if (typeof node !== 'object' || node === null) return undefined;
  const element = node as Element;
  return element.type === type ? element : find(element.props?.children, type);
}
const actionLabel = (element: Element) => (element.props.action as Element).props['aria-label'];

beforeEach(() => {
  vi.clearAllMocks();
  state.refs = [];
  state.phase = 'idle';
  state.ended = false;
  state.join.error = null;
  state.join.isPending = false;
  state.leave.error = null;
});

describe('opening a voice channel joins it', () => {
  it('starts joining on its own, once, however often the screen renders', () => {
    render();
    render();
    render();
    expect(state.join.mutate).toHaveBeenCalledOnce();
  });

  it('joins the way opening a channel does, which a leave on purpose can veto, and retries as an explicit join', () => {
    render();
    expect(state.join.mutate).toHaveBeenLastCalledWith(true);
    const [join] = state.mutations;
    void join?.mutationFn(true);
    expect(state.voice.joinOnOpen).toHaveBeenCalledOnce();
    expect(state.voice.join).not.toHaveBeenCalled();
    void join?.mutationFn(false);
    void join?.mutationFn();
    expect(state.voice.join).toHaveBeenCalledTimes(2);
    expect(state.voice.joinOnOpen).toHaveBeenCalledOnce();
  });

  it('waits until the channel can be used', () => {
    render({ enabled: false });
    expect(state.join.mutate).not.toHaveBeenCalled();
    render({ enabled: true });
    expect(state.join.mutate).toHaveBeenCalledOnce();
  });

  it.each(['joining', 'permission', 'connected', 'standby', 'reconnecting', 'leaving'])(
    'does not start a second join while the phase is %s',
    (phase) => {
      state.phase = phase;
      render();
      expect(state.join.mutate).not.toHaveBeenCalled();
    },
  );

  it('leaves a failed or ended session to the retry action instead of joining again', () => {
    render();
    state.phase = 'joining';
    render();
    state.phase = 'connected';
    render();
    state.phase = 'idle';
    render();
    expect(state.join.mutate).toHaveBeenCalledOnce();
  });
});

describe('what the header says about the join', () => {
  const subtitle = () => render().props.subtitle;
  const words = () => find(subtitle(), 'Text')?.props.children;

  it('shows a spinner and "Đang vào kênh…" while the connection is being made', () => {
    state.phase = 'joining';
    state.join.isPending = true;
    expect(find(subtitle(), 'Spinner')).toBeDefined();
    expect(words()).toBe('Đang vào kênh…');
    state.join.isPending = false;
  });

  it('keeps the spinner for the instant between pressing join and the first phase', () => {
    state.join.isPending = true;
    expect(find(subtitle(), 'Spinner')).toBeDefined();
    state.join.isPending = false;
  });

  // The join mutation stays pending the whole time the sheet waits for the user, so the phase decides, not the mutation.
  it('shows no spinner and does not say it is entering while the permission sheet waits for the user', () => {
    state.phase = 'permission';
    state.join.isPending = true;
    expect(find(subtitle(), 'Spinner')).toBeUndefined();
    expect(words()).toBe('Cần cấp quyền để dùng bộ đàm');
    state.join.isPending = false;
  });

  it('shows no spinner once connected, even while the join request is still wrapping up', () => {
    state.phase = 'connected';
    state.join.isPending = true;
    expect(find(subtitle(), 'Spinner')).toBeUndefined();
    expect(words()).toBe('Trong kênh');
    state.join.isPending = false;
  });
});

describe('what the screen shows', () => {
  it('offers only "Rời kênh" as the header action, whatever the join is doing', () => {
    for (const phase of ['idle', 'joining', 'permission', 'connected']) {
      state.phase = phase;
      expect(actionLabel(render())).toBe('Rời kênh');
    }
  });

  it('opens the permission sheet only while permissions are missing', () => {
    state.phase = 'joining';
    expect(find(render().props.children, 'VoicePermissionSheet')).toBeUndefined();
    state.phase = 'permission';
    const sheet = find(render().props.children, 'VoicePermissionSheet');
    expect(sheet?.props.rows).toEqual([{ permission: 'microphone', status: 'denied', required: true, asked: false }]);
    expect(sheet?.props.pending).toBeNull();
  });

  it('shows which permission is being asked for', () => {
    state.phase = 'permission';
    state.request.isPending = true;
    state.request.variables = 'microphone';
    expect(find(render().props.children, 'VoicePermissionSheet')?.props.pending).toBe('microphone');
    state.request.isPending = false;
  });

  it('shows which permission is being skipped, and a failed skip', () => {
    state.phase = 'permission';
    state.skip.isPending = true;
    state.skip.variables = 'notifications';
    expect(find(render().props.children, 'VoicePermissionSheet')?.props.pending).toBe('notifications');
    state.skip.isPending = false;
    state.skip.error = new Error('storage');
    expect(find(render().props.children, 'VoicePermissionSheet')?.props.error).toBe(state.skip.error);
    state.skip.error = null;
  });

  it('skips an optional permission through the voice, and asks for one the same way', () => {
    state.phase = 'permission';
    const sheet = find(render().props.children, 'VoicePermissionSheet');
    (sheet?.props.onSkip as (permission: string) => void)('notifications');
    expect(state.skip.mutate).toHaveBeenCalledExactlyOnceWith('notifications');
    const [, request, , skip] = state.mutations;
    void request?.mutationFn('microphone');
    void skip?.mutationFn('notifications');
    expect(state.voice.requestPermission).toHaveBeenCalledExactlyOnceWith('microphone');
    expect(state.voice.skipPermission).toHaveBeenCalledExactlyOnceWith('notifications');
  });

  it('keeps a join error retryable', () => {
    state.join.error = new Error('failed');
    const notice = find(render().props.children, 'ToastNotice');
    const action = notice?.props.action as { label: string; onPress: () => void };
    expect(action.label).toBe('Thử lại');
    state.join.mutate.mockClear();
    action.onPress();
    expect(state.join.mutate).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('shows who is in the channel only once the session is live', () => {
    const participants = { count: 3 } as unknown as Parameters<typeof VoiceControls>[0]['participants'];
    const roster = (phase: string) => {
      state.phase = phase;
      return find(render({ participants }).props.subtitle, 'Button');
    };
    for (const phase of ['idle', 'joining', 'permission']) expect(roster(phase)).toBeUndefined();
    for (const phase of ['connected', 'standby', 'reconnecting']) expect(roster(phase)).toBeDefined();
  });

  it('offers to open the walkie-talkie only while voice is closed', () => {
    const onOpenVoice = vi.fn();
    expect(actionLabel(render({ enabled: false, onOpenVoice }))).toBe('Mở bộ đàm');
    expect(render({ enabled: false }).props.action).toBeFalsy();
  });
});

describe('the notice that a connection ended', () => {
  const endedNotice = () =>
    findAll(render().props.children, 'ToastNotice').find((notice) =>
      String(notice.props.children).includes('Kết nối bộ đàm đã kết thúc'),
    );

  it('shows it, with a way to connect again, only for a session that ended on its own', () => {
    expect(endedNotice()).toBeUndefined();
    state.ended = true;
    const notice = endedNotice();
    expect(notice?.props.tone).toBe('info');
    const action = notice?.props.action as { label: string; onPress: () => void };
    expect(action.label).toBe('Thử lại');
    state.join.mutate.mockClear();
    action.onPress();
    expect(state.join.mutate).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('is read from the session, so no phase change of this screen can raise it', () => {
    for (const phase of ['joining', 'connected', 'reconnecting', 'leaving', 'idle']) {
      state.phase = phase;
      expect(endedNotice()).toBeUndefined();
    }
  });

  it('is not what a leave that failed on the phone says: that is the leave error', () => {
    state.leave.error = new Error('could not switch off');
    const notices = findAll(render().props.children, 'ToastNotice');
    expect(notices).toHaveLength(1);
    expect(notices[0]?.props).toMatchObject({ tone: 'error', eventKey: state.leave.error });
  });
});

describe('leaving the channel', () => {
  it('closes the screen from the mutation itself, so a leave finishing after unmount still does', () => {
    const onLeft = vi.fn();
    state.phase = 'connected';
    const element = render({ onLeft });
    const [, , leave] = state.mutations;
    ((element.props.action as Element).props.onPress as () => void)();
    // Nothing is left to a callback of this component: the leave takes no per-call options.
    expect(state.leave.mutate).toHaveBeenCalledExactlyOnceWith();
    expect(onLeft).not.toHaveBeenCalled();
    leave?.onSuccess?.();
    expect(onLeft).toHaveBeenCalledOnce();
  });

  it('leaves from the permission sheet', () => {
    state.phase = 'permission';
    const sheet = find(render().props.children, 'VoicePermissionSheet');
    (sheet?.props.onLeave as () => void)();
    expect(state.leave.mutate).toHaveBeenCalledExactlyOnceWith();
  });
});

describe('moving away from the screen', () => {
  it('withdraws the question about the permissions, so nothing waits or joins later', () => {
    render();
    expect(state.voice.cancelPermissions).not.toHaveBeenCalled();
    state.cleanups.forEach((cleanup) => cleanup());
    expect(state.voice.cancelPermissions).toHaveBeenCalledOnce();
  });
});

it('passes the same ended event after the voice screen remounts', () => {
  state.ended = true;
  const first = findAll(render(), 'ToastNotice').find((node) => node.props.eventKey === state.endedEvent);
  expect(first).toBeDefined();
  state.cleanups.forEach((cleanup) => cleanup());
  state.refs = [];
  const next = findAll(render(), 'ToastNotice').find((node) => node.props.eventKey === first!.props.eventKey);
  expect(next).toBeDefined();
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

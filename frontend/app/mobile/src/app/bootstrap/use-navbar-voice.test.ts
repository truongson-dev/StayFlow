import { beforeEach, expect, it, vi } from 'vitest';
const hooks = vi.hoisted(() => ({
  effects: [] as (() => void | (() => void))[],
  holding: { current: null as unknown },
  listeners: {} as Record<string, (next: string) => void>,
  remove: vi.fn(),
  currentState: 'active',
  platform: 'android',
}));
vi.mock('react', () => ({
  useSyncExternalStore: (_subscribe: unknown, getState: () => unknown) => getState(),
  useRef: () => hooks.holding,
  useState: () => [null, vi.fn()],
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void | (() => void)) => hooks.effects.push(effect),
}));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return hooks.platform;
    },
  },
  AppState: {
    get currentState() {
      return hooks.currentState;
    },
    addEventListener: (event: string, listener: (next: string) => void) => {
      hooks.listeners[event] = listener;
      return { remove: hooks.remove };
    },
  },
}));
import { useNavbarVoice } from './use-navbar-voice';
function fixture(phase = 'connected', access = 'allowed') {
  return {
    store: { subscribe: vi.fn(), getState: () => ({ phase, transmitting: false }) },
    backgroundAccess: { subscribe: vi.fn(), getState: () => access },
    setTransmitting: vi.fn(() => Promise.resolve()),
  };
}
function mount(voice = fixture(), enabled = true) {
  hooks.effects = [];
  const result = useNavbarVoice(voice as unknown as Parameters<typeof useNavbarVoice>[0], enabled, 'channel');
  const cleanup = hooks.effects.map((effect) => effect());
  return { ...result, voice, cleanup };
}
beforeEach(() => {
  hooks.holding.current = null;
  hooks.currentState = 'active';
  hooks.platform = 'android';
  hooks.listeners = {};
  vi.clearAllMocks();
});
it('enables only while held and releases without waiting for the enable operation', async () => {
  const voice = fixture();
  let resolve!: () => void;
  voice.setTransmitting.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const ptt = mount(voice);
  ptt.start();
  ptt.start();
  ptt.stop();
  expect(voice.setTransmitting.mock.calls).toEqual([[true], [false]]);
  resolve();
  await Promise.resolve();
});
it('does not transmit without a connection, access, foreground or permission', () => {
  for (const voice of [fixture('idle'), fixture('connected', 'denied')]) {
    mount(voice).start();
    expect(voice.setTransmitting).not.toHaveBeenCalled();
  }
  const voice = fixture();
  mount(voice, false).start();
  hooks.currentState = 'background';
  mount(voice).start();
  expect(voice.setTransmitting).not.toHaveBeenCalled();
});
it('reports whether a channel has been selected independently of connection readiness', () => {
  expect(mount().channelSelected).toBe(true);
  hooks.effects = [];
  expect(useNavbarVoice(undefined, true, 'channel').channelSelected).toBe(false);
});
it('mutes on background, Android blur, navigation cleanup and unmount', () => {
  for (const cancel of ['change', 'blur', 'navigation', 'unmount']) {
    const ptt = mount();
    ptt.start();
    if (cancel === 'change') hooks.listeners.change!('background');
    else if (cancel === 'blur') hooks.listeners.blur!('');
    else ptt.cleanup[cancel === 'navigation' ? 2 : 0]?.();
    expect(ptt.voice.setTransmitting.mock.calls).toEqual([[true], [false]]);
  }
});
it('does not subscribe to the Android-only blur event on iOS', () => {
  hooks.platform = 'ios';
  const ptt = mount();
  expect(hooks.listeners.blur).toBeUndefined();
  ptt.start();
  hooks.listeners.change!('background');
  expect(ptt.voice.setTransmitting.mock.calls).toEqual([[true], [false]]);
});
it('mutes after an enable failure and ignores a stale press from the previous channel', async () => {
  const previous = fixture();
  previous.setTransmitting.mockRejectedValueOnce(new Error('denied'));
  const old = mount(previous);
  old.start();
  old.stop();
  const next = mount();
  next.start();
  await Promise.resolve();
  expect(next.voice.setTransmitting.mock.calls).toEqual([[true]]);
  next.stop();
  expect(next.voice.setTransmitting.mock.calls).toEqual([[true], [false]]);
});

it('blocks a stale press immediately when duty admission closes before rerender', () => {
  let admitted = true;
  const voice = fixture();
  const ptt = useNavbarVoice(voice as unknown as Parameters<typeof useNavbarVoice>[0], true, 'channel', () => admitted);
  admitted = false;
  ptt.start();
  expect(voice.setTransmitting).not.toHaveBeenCalled();
});
// A permission question waits for the user, not for a connection: nothing is connecting while the sheet is open.
it.each([
  ['joining', true],
  ['permission', false],
  ['reconnecting', true],
  ['connected', false],
  ['idle', false],
])('reports the %s phase as connecting: %s', (phase, connecting) => {
  expect(mount(fixture(phase)).connecting).toBe(connecting);
});

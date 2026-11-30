import type * as ReactModule from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
type Slot = { deps?: readonly unknown[]; cleanup?: void | (() => void) };
const runtime = vi.hoisted(() => ({
  foreground: true,
  listeners: [] as ((state: string) => void)[],
  load: vi.fn(),
  player: { status: 'readyToPlay', playing: false, staysActiveInBackground: true, pause: vi.fn(), play: vi.fn() },
  /** What React keeps for one mounted tree: state, refs and the effects of the last render, by hook position. */
  state: [] as unknown[],
  refs: [] as { current: unknown }[],
  slots: [] as Slot[],
  queued: [] as { index: number; effect: () => void | (() => void); deps?: readonly unknown[] }[],
  cursor: { state: 0, ref: 0, effect: 0 },
  changed: false,
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useState: (initial: unknown) => {
    const index = runtime.cursor.state++;
    if (!(index in runtime.state))
      runtime.state[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [
      runtime.state[index],
      (next: unknown) => {
        runtime.state[index] =
          typeof next === 'function' ? (next as (value: unknown) => unknown)(runtime.state[index]) : next;
        runtime.changed = true;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = runtime.cursor.ref++;
    return (runtime.refs[index] ??= { current: initial });
  },
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) =>
    runtime.queued.push({ index: runtime.cursor.effect++, effect, deps }),
}));
vi.mock('react-native', () => ({
  Modal: 'Modal',
  Pressable: 'Pressable',
  AppState: {
    get currentState() {
      return runtime.foreground ? 'active' : 'background';
    },
    addEventListener: (_event: string, listener: (state: string) => void) => {
      runtime.listeners.push(listener);
      return { remove: vi.fn() };
    },
  },
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('expo', () => ({ useEvent: (_player: unknown, _event: string, initial: unknown) => initial }));
vi.mock('expo-video', () => ({
  VideoView: 'VideoView',
  useVideoPlayer: (source: unknown, setup: (player: typeof runtime.player) => void) => {
    runtime.load(source);
    setup(runtime.player);
    return runtime.player;
  },
}));
vi.mock('tamagui', () => ({ Spinner: 'Spinner', YStack: 'Stack', XStack: 'XStack' }));
vi.mock('./button', () => ({ Button: 'Button' }));
vi.mock('./typography', () => ({ Text: 'Text' }));
vi.mock('../i18n/use-ui-text', () => ({ useUiText: () => (key: string) => key }));
import { VideoAttachment as AttachmentVideo } from './video-attachment.native';
import { ToastNotice } from './toast';
import { mediaLoadBudgetMs } from './media-load-budget';
const props = {
  name: 'clip',
  source: { uri: 'https://example.test/media', headers: { Authorization: 'test-session' } },
};
type Element = { type: unknown; key: string | null; props: { children?: unknown; [key: string]: unknown } };
const elements = (value: unknown): Element[] =>
  Array.isArray(value)
    ? value.flatMap(elements)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Element, ...elements((value as Element).props.children)]
      : [];
/** One pass of React over the tree: render, run the effects whose inputs changed, and again while they set state. */
function render(overrides: Record<string, unknown> = {}) {
  let tree: ReturnType<typeof AttachmentVideo> | undefined;
  let preview: Element | undefined;
  let view: unknown;
  for (let pass = 0; pass < 5; pass++) {
    runtime.changed = false;
    runtime.cursor = { state: 0, ref: 0, effect: 0 };
    runtime.queued = [];
    tree = AttachmentVideo({ ...props, autoLoad: true, ...overrides });
    const first = tree.props.children[0] as Element | false;
    preview = first || undefined;
    view =
      typeof preview?.type === 'function' ? (preview.type as (props: unknown) => unknown)(preview.props) : undefined;
    for (const { index, effect, deps } of runtime.queued) {
      const slot = (runtime.slots[index] ??= {});
      if (deps && slot.deps && deps.every((dep, at) => Object.is(dep, slot.deps?.[at]))) continue;
      slot.cleanup?.();
      slot.cleanup = effect();
      slot.deps = deps;
    }
    if (!runtime.changed) break;
  }
  return { tree: tree!, preview, view };
}
const failedNotice = (view: unknown) => elements(view).find((node) => node.type === ToastNotice);
const spinner = (view: unknown) => elements(view).find((node) => node.type === 'Spinner');
beforeEach(() => {
  vi.useFakeTimers();
  runtime.foreground = true;
  runtime.listeners = [];
  runtime.player.status = 'readyToPlay';
  runtime.state = [];
  runtime.refs = [];
  runtime.slots = [];
  vi.clearAllMocks();
});
afterEach(() => {
  runtime.slots.forEach((slot) => slot.cleanup?.());
  vi.useRealTimers();
});
it('loads the authenticated inline preview immediately without starting playback', () => {
  render();
  expect(runtime.load).toHaveBeenCalledWith({ ...props.source, useCaching: false });
  expect(runtime.player.play).not.toHaveBeenCalled();
  expect(runtime.player.staysActiveInBackground).toBe(false);
  for (const listener of runtime.listeners) listener('background');
  expect(runtime.player.pause).toHaveBeenCalled();
});
it('does not create a preview player while the app is in the background', () => {
  runtime.foreground = false;
  const { tree } = render();
  expect(tree.props.children[0]).toBe(false);
  expect(runtime.load).not.toHaveBeenCalled();
});
it('preserves explicit viewing for attachments outside chat', () => {
  const { tree } = render({ autoLoad: false });
  expect(tree.props.children[0].props.children).toBe('Xem video');
  expect(runtime.load).not.toHaveBeenCalled();
});

it('shows the failed state with a retry once a load that never answers has run out its 20 seconds', () => {
  runtime.player.status = 'loading';
  expect(spinner(render().view)).toBeDefined();
  vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
  let { view } = render();
  expect(failedNotice(view)).toBeUndefined();
  expect(spinner(view)).toBeDefined();
  vi.advanceTimersByTime(1);
  ({ view } = render());
  const notice = failedNotice(view)!;
  expect(notice.props.children).toBe('Không tải được');
  expect(notice.props.action).toMatchObject({ label: 'Thử lại' });
  expect(spinner(view)).toBeUndefined();
});

it('never shows the failed state for a load that finished in time', () => {
  runtime.player.status = 'loading';
  render();
  vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
  runtime.player.status = 'readyToPlay';
  render();
  vi.advanceTimersByTime(10 * mediaLoadBudgetMs);
  const { view } = render();
  expect(failedNotice(view)).toBeUndefined();
  expect(spinner(view)).toBeUndefined();
});

it('does not call a video that played and then buffers a failed load', () => {
  runtime.player.status = 'readyToPlay';
  render();
  runtime.player.status = 'loading';
  render();
  vi.advanceTimersByTime(10 * mediaLoadBudgetMs);
  expect(failedNotice(render().view)).toBeUndefined();
});

it('shows the failed state at once on a real error, with no wait for the budget', () => {
  runtime.player.status = 'error';
  const { view } = render();
  expect(failedNotice(view)!.props.children).toBe('Không tải được');
  expect(spinner(view)).toBeUndefined();
});

it('retries by mounting the preview again, which starts a fresh load with a fresh budget', () => {
  runtime.player.status = 'loading';
  render();
  vi.advanceTimersByTime(mediaLoadBudgetMs);
  const failed = render();
  const attempt = failed.preview!.key;
  (failedNotice(failed.view)!.props.action as { onPress: () => void }).onPress();
  const retried = render();
  expect(retried.preview!.key).not.toBe(attempt);
});

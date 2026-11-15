import type * as ReactModule from 'react';
import type * as UiModule from '@di/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type Slot = { deps?: readonly unknown[]; cleanup?: void | (() => void) };
const runtime = vi.hoisted(() => ({
  foreground: true,
  listeners: [] as ((state: string) => void)[],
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
    if (!(index in runtime.state)) runtime.state[index] = initial;
    return [
      runtime.state[index],
      (next: unknown) => {
        runtime.state[index] = next;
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
  Image: 'Image',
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
vi.mock('@di/ui/image-viewer.native', () => ({ ImageViewer: 'ImageViewer' }));
vi.mock('@di/ui', async (original) => {
  const { useMediaLoadBudget, mediaLoadBudgetMs } = await original<typeof UiModule>();
  return {
    ToastNotice: 'ToastNotice',
    Button: 'Button',
    Spinner: 'Spinner',
    Stack: 'Stack',
    useMediaLoadBudget,
    mediaLoadBudgetMs,
  };
});
vi.mock('../../../shared/lib', async () => ({
  ...(await vi.importActual<object>('../../../shared/lib/app-state')),
  useMobileText: () => ({ t: (key: string, ...values: string[]) => key.replace('{0}', values[0] ?? '') }),
}));
import { mediaLoadBudgetMs } from '@di/ui';
import { AttachmentImage } from './attachment-image';

type Element = { type: unknown; key: string | null; props: { children?: unknown; [key: string]: unknown } };
const elements = (value: unknown): Element[] =>
  Array.isArray(value)
    ? value.flatMap(elements)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Element, ...elements((value as Element).props.children)]
      : [];
/** One pass of React over the component: render, run the effects whose inputs changed, and again while they set state. */
function render(autoLoad = true) {
  let view: unknown;
  for (let pass = 0; pass < 5; pass++) {
    runtime.changed = false;
    runtime.cursor = { state: 0, ref: 0, effect: 0 };
    runtime.queued = [];
    view = AttachmentImage({ name: 'photo', source: { uri: 'https://example.test/photo' }, autoLoad });
    for (const { index, effect, deps } of runtime.queued) {
      const slot = (runtime.slots[index] ??= {});
      if (deps && slot.deps && deps.every((dep, at) => Object.is(dep, slot.deps?.[at]))) continue;
      slot.cleanup?.();
      slot.cleanup = effect();
      slot.deps = deps;
    }
    if (!runtime.changed) break;
  }
  const found = elements(view);
  const find = (type: string) => found.find((node) => node.type === type);
  return {
    image: find('Image'),
    notice: find('ToastNotice'),
    spinner: find('Spinner'),
    retry: found.find((node) => node.type === 'Button' && node.props.children === 'Thử lại'),
    toggle: found.find((node) => node.type === 'Button' && node.props.children !== 'Thử lại'),
  };
}
const press = (button: Element | undefined) => (button!.props.onPress as () => void)();

beforeEach(() => {
  vi.useFakeTimers();
  runtime.foreground = true;
  runtime.listeners = [];
  runtime.state = [];
  runtime.refs = [];
  runtime.slots = [];
});
afterEach(() => {
  runtime.slots.forEach((slot) => slot.cleanup?.());
  vi.useRealTimers();
});

describe('an image that loads for ever', () => {
  it('shows the failed state with a retry once its 20 seconds have run out, and not before', () => {
    expect(render().image).toBeDefined();
    vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
    expect(render().notice).toBeUndefined();
    vi.advanceTimersByTime(1);
    const failed = render();
    expect(failed.notice!.props.children).toBe('Không tải được');
    expect(failed.retry).toBeDefined();
    expect(failed.image).toBeUndefined();
    expect(failed.spinner).toBeUndefined();
  });

  it('keeps the spinner for the load that has started until the budget runs out', () => {
    render();
    (render().image!.props.onLoadStart as () => void)();
    vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
    expect(render().spinner).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(render().spinner).toBeUndefined();
    expect(render().notice).toBeDefined();
  });

  it('never shows it for an image that finished loading in time', () => {
    (render().image!.props.onLoadStart as () => void)();
    vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
    (render().image!.props.onLoadEnd as () => void)();
    render();
    vi.advanceTimersByTime(10 * mediaLoadBudgetMs);
    const settled = render();
    expect(settled.notice).toBeUndefined();
    expect(settled.image).toBeDefined();
  });

  it('retries with a fresh load and a fresh 20 seconds', () => {
    render();
    vi.advanceTimersByTime(mediaLoadBudgetMs);
    press(render().retry);
    const retried = render();
    expect(retried.image).toBeDefined();
    expect(retried.notice).toBeUndefined();
    vi.advanceTimersByTime(mediaLoadBudgetMs - 1);
    expect(render().notice).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(render().notice).toBeDefined();
  });

  it('does not count the time the app spends in the background', () => {
    render();
    vi.advanceTimersByTime(mediaLoadBudgetMs / 2);
    runtime.foreground = false;
    for (const listener of runtime.listeners) listener('background');
    expect(render().image).toBeUndefined();
    vi.advanceTimersByTime(10 * mediaLoadBudgetMs);
    runtime.foreground = true;
    for (const listener of runtime.listeners) listener('active');
    expect(render().notice).toBeUndefined();
    expect(render().image).toBeDefined();
    vi.advanceTimersByTime(mediaLoadBudgetMs);
    expect(render().notice).toBeDefined();
  });
});

describe('an image that fails with an error', () => {
  it('shows the same failed state at once, with no wait for the budget', () => {
    (render().image!.props.onError as () => void)();
    const failed = render();
    expect(failed.notice!.props.children).toBe('Không tải được');
    expect(failed.retry).toBeDefined();
    expect(failed.image).toBeUndefined();
  });
});

describe('an image the user chose to view', () => {
  it('runs no budget until it is shown, and bounds the load that follows', () => {
    expect(render(false).image).toBeUndefined();
    vi.advanceTimersByTime(10 * mediaLoadBudgetMs);
    expect(render(false).notice).toBeUndefined();
    press(render(false).toggle);
    expect(render(false).image).toBeDefined();
    vi.advanceTimersByTime(mediaLoadBudgetMs);
    const failed = render(false);
    expect(failed.notice).toBeDefined();
    expect(failed.image).toBeUndefined();
    expect(failed.toggle!.props.children).toBe('Xem ảnh');
    expect(failed.notice!.props.children).toBe('Không tải được');
    expect(failed.retry).toBeDefined();
    press(failed.retry);
    expect(render(false).image).toBeDefined();
  });
});

it('offers retry after a manually loaded image reports an error', () => {
  press(render(false).toggle);
  (render(false).image!.props.onError as () => void)();
  const failed = render(false);
  expect(failed.notice!.props.children).toBe('Không tải được');
  expect(failed.retry).toBeDefined();
  press(failed.retry);
  expect(render(false).image).toBeDefined();
  expect(render(false).notice).toBeUndefined();
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

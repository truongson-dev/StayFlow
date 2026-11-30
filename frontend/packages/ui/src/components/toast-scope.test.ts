import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  cursor: 0,
  effects: [] as (() => unknown)[],
  controller: { show: vi.fn(), dismiss: vi.fn() },
  queue: { entries: [] as unknown[], show: vi.fn(), dismiss: vi.fn(), answer: vi.fn() },
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useId: () => 'owner',
  useMemo: (factory: () => unknown) => factory(),
  useContext: () => state.controller,
  useRef: (initial: unknown) => ((state.refs[state.cursor] ??= { current: initial }), state.refs[state.cursor++]),
  useEffect: (effect: () => unknown) => state.effects.push(effect),
}));
const Toast = vi.hoisted(() => Object.assign(() => null, { Title: 'ToastTitle', Close: 'ToastClose' }));
vi.mock('tamagui', () => ({
  Toast,
  ToastProvider: 'ToastProvider',
  XStack: 'XStack',
  YStack: 'YStack',
  useWindowDimensions: () => ({ width: 360 }),
}));
vi.mock('../icons', () => ({
  CheckCircle: 'CheckCircle',
  CircleAlert: 'CircleAlert',
  Info: 'Info',
  TriangleAlert: 'TriangleAlert',
  X: 'X',
}));
vi.mock('./button', () => ({ Button: 'Button' }));
vi.mock('./typography', () => ({ Text: 'Text' }));
vi.mock('./toast-viewport', () => ({ ToastViewport: 'ToastViewport' }));
vi.mock('./use-reduced-motion', () => ({ useReducedMotion: () => false }));
vi.mock('../i18n/use-ui-text', () => ({ useUiText: () => (key: string) => key }));
vi.mock('./toast-queue', () => ({ useToastQueue: () => state.queue }));
import { AppToasts, ToastNotice } from './toast';

type Element = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, type));
  if (typeof node !== 'object' || node === null) return [];
  const element = node as Element;
  return [...(element.type === type ? [element] : []), ...all(element.props?.children, type)];
}

beforeEach(() => {
  vi.clearAllMocks();
  state.refs = [];
  state.queue.entries = [];
});

describe('closing a toast', () => {
  const failure = new Error('voice unavailable');
  const retry = vi.fn();
  const entry = {
    id: 'a',
    revision: 1,
    message: 'Chưa vào được kênh',
    tone: 'error',
    event: failure,
    action: { label: 'Thử lại', onPress: retry },
    onDismiss: vi.fn(),
  };
  const render = () => {
    state.queue.entries = [entry];
    return AppToasts({ children: null }) as unknown as Element;
  };

  it('answers its event when the close button is pressed', () => {
    const [close] = all(render(), 'ToastClose');
    (close?.props.onPress as () => void)();
    expect(state.queue.answer).toHaveBeenCalledExactlyOnceWith(entry);
  });

  it('answers its event when the toast is swiped away', () => {
    const [toast] = all(render(), Toast);
    (toast?.props.onSwipeEnd as () => void)();
    expect(state.queue.answer).toHaveBeenCalledExactlyOnceWith(entry);
  });

  it('answers its event when the action is pressed, and then runs the action', () => {
    const button = all(render(), 'Button').find((candidate) => candidate.props.children === 'Thử lại');
    (button?.props.onPress as () => void)();
    expect(state.queue.answer).toHaveBeenCalledExactlyOnceWith(entry);
    expect(state.queue.dismiss).toHaveBeenCalledWith('a');
    expect(retry).toHaveBeenCalledOnce();
  });

  it('does not answer a toast that only ran out of time', () => {
    const [toast] = all(render(), Toast);
    (toast?.props.onOpenChange as (open: boolean) => void)(false);
    expect(state.queue.dismiss).toHaveBeenCalledWith('a');
    expect(state.queue.answer).not.toHaveBeenCalled();
  });
});

describe('a notice that reports a failure', () => {
  const failure = new Error('Offline');
  /** One render of the notice, followed by its effects; the cleanups are what unmounting runs. */
  const render = (eventKey: unknown) => {
    state.cursor = 0;
    state.effects = [];
    ToastNotice({ children: 'Chưa vào được kênh', tone: 'error', eventKey });
    return state.effects.map((effect) => effect()).filter((cleanup) => typeof cleanup === 'function') as (() => void)[];
  };
  const unmount = (cleanups: (() => void)[]) => {
    cleanups.forEach((cleanup) => cleanup());
    state.refs = [];
  };

  it('hands the failure to the toast scope, so what the user closes can be remembered per failure', () => {
    render(failure);
    expect(state.controller.show).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'Chưa vào được kênh', tone: 'error', event: failure }),
    );
  });

  it('shows the same failure once however often it renders', () => {
    render(failure);
    render(failure);
    render(failure);
    expect(state.controller.show).toHaveBeenCalledOnce();
  });

  it('shows a different failure', () => {
    render(failure);
    render(new Error('Offline'));
    expect(state.controller.show).toHaveBeenCalledTimes(2);
  });

  it('takes its toast away when it unmounts, and offers it again when it mounts with the failure still there', () => {
    unmount(render(failure));
    expect(state.controller.dismiss).toHaveBeenCalledWith('owner');
    render(failure);
    expect(state.controller.show).toHaveBeenCalledTimes(2);
  });
});

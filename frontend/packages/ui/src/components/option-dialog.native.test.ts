import { beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  platform: 'ios',
  cursor: 0,
  refs: [] as { current: unknown }[],
  effects: [] as (() => unknown)[],
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
  useRef: (initial: unknown) => (runtime.refs[runtime.cursor++] ??= { current: initial }),
  useEffect: (effect: () => unknown) => {
    runtime.effects.push(effect);
  },
  useCallback: (callback: unknown) => callback,
}));
vi.mock('react-native', () => ({
  Modal: 'Modal',
  ScrollView: 'ScrollView',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  TextInput: { State: { currentlyFocusedInput: () => null } },
  View: 'View',
  Platform: {
    get OS() {
      return runtime.platform;
    },
  },
  Keyboard: { isVisible: () => false, addListener: () => ({ remove: vi.fn() }) },
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('tamagui', () => ({ XStack: 'XStack', YStack: 'YStack' }));
vi.mock('./toast', () => ({ AppToasts: 'ToastScope' }));
vi.mock('./button', () => ({ Button: 'Button' }));
vi.mock('./typography', () => ({ Text: 'Text' }));
vi.mock('./form-scroll-view.native', () => ({ FormScrollHost: 'FormScrollHost' }));
vi.mock('../icons', () => ({ X: 'X' }));
vi.mock('../i18n/use-ui-text', () => ({ useUiText: () => (key: string) => key }));
import { ContentDialog } from './option-dialog.native';

type Props = Parameters<typeof ContentDialog>[0];
/** One render of the dialog: its hooks keep their refs between calls, and its effects run after it. */
const render = (props: Partial<Props>) => {
  runtime.cursor = 0;
  runtime.effects = [];
  const tree = ContentDialog({ title: 'Dialog', onClose: vi.fn(), children: null, ...props });
  for (const effect of runtime.effects) effect();
  return tree as unknown as { props: { visible: boolean; onDismiss?: () => void } };
};

beforeEach(() => {
  runtime.platform = 'ios';
  runtime.refs = [];
});

it('is visible by default so a dialog rendered only while open behaves as before', () => {
  expect(render({}).props.visible).toBe(true);
});

it('hands the modal the visibility and the finished-closing callback', () => {
  const onDismissed = vi.fn();
  const tree = render({ visible: false, onDismissed });
  expect(tree.props.visible).toBe(false);
  expect(tree.props.onDismiss).toBe(onDismissed);
});

it('on iOS reports the dismissal only through the modal, never from the visibility change', () => {
  const onDismissed = vi.fn();
  render({ visible: true, onDismissed });
  render({ visible: false, onDismissed });
  expect(onDismissed).not.toHaveBeenCalled();
});

it('on Android reports the dismissal right after the dialog stopped being visible, once', () => {
  runtime.platform = 'android';
  const onDismissed = vi.fn();
  render({ visible: true, onDismissed });
  expect(onDismissed).not.toHaveBeenCalled();
  render({ visible: false, onDismissed });
  expect(onDismissed).toHaveBeenCalledOnce();
  render({ visible: false, onDismissed });
  expect(onDismissed).toHaveBeenCalledOnce();
});

it('on Android reports nothing for a dialog that was never shown', () => {
  runtime.platform = 'android';
  const onDismissed = vi.fn();
  render({ visible: false, onDismissed });
  render({ visible: false, onDismissed });
  expect(onDismissed).not.toHaveBeenCalled();
});

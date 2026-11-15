import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const hooks = vi.hoisted(() => ({
  effects: [] as (() => () => void)[],
  setState: vi.fn(),
  failure: null as unknown,
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useRef: (value: unknown) => ({ current: value }),
  // The error state starts as null; a test can render the shell as if resolving had failed.
  useState: (value: unknown) => [value === null ? hooks.failure : value, hooks.setState],
  useEffect: (effect: () => () => void) => hooks.effects.push(effect),
}));
vi.mock('@di/ui', () => ({
  Button: 'Button',
  LoadFailedState: 'LoadFailedState',
  LoadingSkeleton: 'LoadingSkeleton',
  Stack: 'Stack',
  Text: 'Text',
  ToastNotice: 'ToastNotice',
}));
vi.mock('../../shared/lib', () => ({
  useMobileText: () => ({ t: (key: string) => key, errorText: (error: Error) => error.message }),
}));
import { PendingNavigation } from './pending-navigation';
beforeEach(() => {
  hooks.effects = [];
  hooks.failure = null;
  vi.clearAllMocks();
});
it('renders the destination skeleton before starting asynchronous navigation', async () => {
  let finish!: (value: string) => void;
  const resolve = vi.fn(
    () =>
      new Promise<string>((done) => {
        finish = done;
      }),
  );
  const onResolved = vi.fn();
  const tree = PendingNavigation({ resolve, onResolved, variant: 'chat' });
  expect(tree.props.children.type).toBe('LoadingSkeleton');
  expect(resolve).not.toHaveBeenCalled();
  hooks.effects[0]!();
  expect(onResolved).not.toHaveBeenCalled();
  finish('channel');
  await Promise.resolve();
  expect(onResolved).toHaveBeenCalledWith('channel');
});
it('aborts on Back and ignores a late result instead of reopening the destination', async () => {
  let finish!: (value: string) => void;
  let signal!: AbortSignal;
  const onResolved = vi.fn();
  PendingNavigation({
    resolve: (next) => {
      signal = next;
      return new Promise<string>((done) => {
        finish = done;
      });
    },
    onResolved,
    variant: 'detail',
  });
  const cleanup = hooks.effects[0]!();
  cleanup();
  expect(signal.aborted).toBe(true);
  finish('task');
  await Promise.resolve();
  expect(onResolved).not.toHaveBeenCalled();
});
it('keeps failures on the destination shell and does not open protected content', async () => {
  const failure = new Error('Not found');
  const onResolved = vi.fn();
  PendingNavigation({ resolve: () => Promise.reject(failure), onResolved, variant: 'detail' });
  hooks.effects[0]!();
  await Promise.resolve();
  await Promise.resolve();
  expect(hooks.setState).toHaveBeenCalledWith(failure);
  expect(onResolved).not.toHaveBeenCalled();
});
it('keeps a failed resolve explained with a retry after its toast is dismissed (R7-console-02)', () => {
  hooks.failure = new Error('Network down');
  const tree = PendingNavigation({ resolve: vi.fn(), onResolved: vi.fn(), variant: 'chat' });
  const [toast, status] = tree.props.children.props.children;
  expect(toast.type).toBe('ToastNotice');
  expect(toast.props.children).toBe('Network down');
  expect(status.type).toBe('LoadFailedState');
  expect(status.props.message).toBe('Chưa tải được cuộc trò chuyện.');
  status.props.onRetry();
  const next = hooks.setState.mock.calls.at(-1)![0] as (attempt: number) => number;
  expect(next(1)).toBe(2);
  expect(toast.props.action.onPress).toBe(status.props.onRetry);
});

vi.mock('../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

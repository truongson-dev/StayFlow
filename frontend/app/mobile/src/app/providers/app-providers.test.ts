import type * as ReactModule from 'react';
import { expect, it, vi } from 'vitest';
import { AppProviders } from './app-providers';

const lifecycle = vi.hoisted(() => ({
  effect: undefined as (() => void | (() => void)) | undefined,
  stateChanged: undefined as ((state: string) => void) | undefined,
  setFocused: vi.fn(),
  remove: vi.fn(),
  connect: vi.fn(),
  dispose: vi.fn(),
  restoreConnect: vi.fn(),
  restoreDisconnect: vi.fn(),
  prepareInstallation: vi.fn(async () => undefined),
  startup: 'ready',
}));

// Exercise the provider's actual effect callback without a DOM/native renderer.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useState: <T>(initial: T | (() => T)) => [
    typeof initial === 'function' ? (initial as () => T)() : initial,
    () => undefined,
  ],
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  useEffect: (effect: () => void | (() => void)) => {
    lifecycle.effect = effect;
  },
}));
vi.mock('@tanstack/react-query', () => ({
  QueryClientProvider: () => null,
  focusManager: { setFocused: lifecycle.setFocused },
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_event: string, listener: (state: string) => void) => {
      lifecycle.stateChanged = listener;
      return { remove: lifecycle.remove };
    },
  },
}));
vi.mock('@di/ui', () => ({
  UIProvider: () => null,
  createMobileUIConfig: () => ({}),
  ToastNotice: 'ToastNotice',
  Button: 'Button',
  Spinner: 'Spinner',
  SvgAsset: 'SvgAsset',
  diidCompanyRoundAsset: { xml: '' },
  Text: 'Text',
  YStack: 'YStack',
}));
vi.mock('../../shared/platform', () => ({
  getAppearanceTheme: () => 'light',
  subscribeAppearanceTheme: () => () => undefined,
  hydrateAppearanceTheme: async () => undefined,
  getAppLanguage: () => 'vi',
  subscribeAppLanguage: () => () => undefined,
  hydrateAppLanguage: async () => undefined,
  nameStaffChannel: async () => undefined,
}));
vi.mock('./i18n', () => ({ mobileI18n: {}, translateApp: (key: string) => key }));
vi.mock('./system-appearance', () => ({ SystemAppearance: 'SystemAppearance' }));
vi.mock('../../shared/lib', () => ({ useMobileText: () => ({ t: (key: string) => key }) }));
vi.mock('./platform-runtime', () => ({
  createPlatformRuntime: () => ({
    rememberedSession: {
      store: { subscribe: () => () => undefined, getState: () => ({ status: lifecycle.startup, error: null }) },
      connect: lifecycle.restoreConnect,
      disconnect: lifecycle.restoreDisconnect,
    },
    prepareInstallation: lifecycle.prepareInstallation,
    signIn: { connect: lifecycle.connect, dispose: lifecycle.dispose },
    recovery: { connect: () => undefined, dispose: () => undefined },
    resources: { cleanup: async () => undefined, disposeWorkflows: () => undefined },
    reportError: () => undefined,
  }),
}));

it('prepares installation storage before session restore and reconnects when React replays the effect', async () => {
  AppProviders({ config: { apiBaseUrl: 'https://example.invalid' } });
  expect(lifecycle.effect).toBeTypeOf('function');
  const cleanup = lifecycle.effect?.();
  await vi.waitFor(() => expect(lifecycle.restoreConnect).toHaveBeenCalledTimes(1));
  expect(lifecycle.prepareInstallation.mock.invocationCallOrder[0]).toBeLessThan(
    lifecycle.restoreConnect.mock.invocationCallOrder[0]!,
  );
  expect(lifecycle.connect).toHaveBeenCalledTimes(1);
  expect(lifecycle.setFocused).toHaveBeenLastCalledWith(true);
  lifecycle.stateChanged?.('background');
  expect(lifecycle.setFocused).toHaveBeenLastCalledWith(false);
  expect(lifecycle.dispose).not.toHaveBeenCalled();
  lifecycle.stateChanged?.('active');
  expect(lifecycle.setFocused).toHaveBeenLastCalledWith(true);
  expect(cleanup).toBeTypeOf('function');
  cleanup?.();
  expect(lifecycle.dispose).toHaveBeenCalledTimes(1);
  const finalCleanup = lifecycle.effect?.();
  await vi.waitFor(() => expect(lifecycle.restoreConnect).toHaveBeenCalledTimes(2));
  expect(lifecycle.connect).toHaveBeenCalledTimes(2);
  finalCleanup?.();
  expect(lifecycle.dispose).toHaveBeenCalledTimes(2);
  expect(lifecycle.restoreDisconnect).toHaveBeenCalledTimes(2);
  expect(lifecycle.remove).toHaveBeenCalledTimes(2);
});

it('does not start session restoration when installation cleanup fails', async () => {
  const restores = lifecycle.restoreConnect.mock.calls.length;
  const preparations = lifecycle.prepareInstallation.mock.calls.length;
  lifecycle.prepareInstallation.mockRejectedValueOnce(new Error('keychain unavailable'));
  AppProviders({ config: { apiBaseUrl: 'https://example.invalid' } });
  const cleanup = lifecycle.effect?.();
  await vi.waitFor(() => expect(lifecycle.prepareInstallation).toHaveBeenCalledTimes(preparations + 1));
  expect(lifecycle.restoreConnect).toHaveBeenCalledTimes(restores);
  cleanup?.();
});

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];

it('keeps the failed session restore explained on the screen itself, not only in the toast (R7-android-01)', () => {
  lifecycle.startup = 'error';
  const status = nodes(AppProviders({ config: { apiBaseUrl: 'https://example.invalid' } })).find(
    (node) => typeof node.type === 'function' && node.type.name === 'StartupStatus',
  )!;
  const screen = nodes((status.type as (props: Node['props']) => unknown)(status.props));
  const toast = screen.find((node) => node.type === 'ToastNotice')!;
  expect(toast.props.tone).toBe('error');
  expect(toast.props.action).toMatchObject({ label: 'Thử lại', onPress: status.props.onRetry });
  // Dismissing the toast removes only the toast: the brand, the muted explanation and both actions stay.
  const withoutToast = screen.filter((node) => node !== toast && !nodes(toast.props.children).includes(node));
  expect(withoutToast.find((node) => node.type === 'SvgAsset')?.props.label).toBe('StayFlow');
  expect(withoutToast.find((node) => node.type === 'Text' && node.props.muted)?.props.children).toBe(
    'Chưa kết nối được máy chủ để khôi phục phiên đăng nhập.',
  );
  const buttons = withoutToast.filter((node) => node.type === 'Button');
  expect(buttons.map((node) => [node.props.intent, node.props.children])).toEqual([
    [undefined, 'Thử lại'],
    ['outline', 'Dùng tài khoản khác'],
  ]);
  expect(buttons[0]!.props.onPress).toBe(status.props.onRetry);
  lifecycle.startup = 'ready';
});

it('hands the active app theme to the system appearance once, above every screen', () => {
  const system = nodes(AppProviders({ config: { apiBaseUrl: 'https://example.invalid' } })).filter(
    (node) => node.type === 'SystemAppearance',
  );
  expect(system).toHaveLength(1);
  expect(system[0]!.props.theme).toBe('light');
  expect(system[0]!.props.onError).toBeTypeOf('function');
});

vi.mock('../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

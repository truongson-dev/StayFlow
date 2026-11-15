import type * as ReactModule from 'react';
import { expect, it, vi } from 'vitest';
import { AppProviders } from './app-providers';

const lifecycle = vi.hoisted(() => ({
  effect: undefined as (() => void | (() => void)) | undefined,
  connect: vi.fn(),
  dispose: vi.fn(),
  restoreConnect: vi.fn(),
  restoreDisconnect: vi.fn(),
}));

// Exercise the provider's actual effect callback without a DOM/native renderer.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useState: <T>(initial: T | (() => T)) => [typeof initial === 'function' ? (initial as () => T)() : initial, vi.fn()],
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  useEffect: (effect: () => void | (() => void)) => {
    lifecycle.effect = effect;
  },
}));
vi.mock('@tanstack/react-query', () => ({ QueryClientProvider: () => null }));
vi.mock('@di/ui', () => ({
  UIProvider: () => null,
  createDesktopUIConfig: () => ({}),
  uiCatalogs: {},
  uiNamespace: 'ui',
}));
vi.mock('@di/ui/desktop.web', () => ({ desktopFontCSS: '', DesktopPresentation: () => null }));
vi.mock('./platform-runtime', () => ({
  createPlatformRuntime: () => ({
    rememberedSession: {
      store: { subscribe: () => () => undefined, getState: () => ({ status: 'ready', error: null }) },
      connect: lifecycle.restoreConnect,
      disconnect: lifecycle.restoreDisconnect,
    },
    signIn: { connect: lifecycle.connect, dispose: lifecycle.dispose },
    recovery: { connect: () => undefined, dispose: () => undefined },
    resources: { cleanup: async () => undefined, disposeWorkflows: () => undefined },
  }),
}));

it('wires cleanup on unmount and reconnects when React replays the effect', () => {
  AppProviders({ config: { apiBaseUrl: 'https://example.invalid' } });
  expect(lifecycle.effect).toBeTypeOf('function');
  const cleanup = lifecycle.effect?.();
  expect(lifecycle.connect).toHaveBeenCalledTimes(1);
  expect(lifecycle.restoreConnect).toHaveBeenCalledTimes(1);
  expect(cleanup).toBeTypeOf('function');
  cleanup?.();
  expect(lifecycle.dispose).toHaveBeenCalledTimes(1);
  const finalCleanup = lifecycle.effect?.();
  expect(lifecycle.connect).toHaveBeenCalledTimes(2);
  finalCleanup?.();
  expect(lifecycle.dispose).toHaveBeenCalledTimes(2);
  expect(lifecycle.restoreDisconnect).toHaveBeenCalledTimes(2);
});

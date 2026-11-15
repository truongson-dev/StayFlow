import { expect, it, vi } from 'vitest';
import { createPlatformRuntime } from './platform-runtime';
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: {
      sendMessage: async () => ({ ok: true }),
      onMessage: { addListener: () => undefined, removeListener: () => undefined },
    },
  },
}));
vi.mock('../config', () => ({ accommodationConfig: { id: 'hotel' } }));
vi.mock('./app-update-port', () => ({
  createExtensionUpdatePort: () => ({
    poll: false,
    active: () => false,
    subscribe: () => () => {},
    check: async () => null,
    apply: async () => 'cancelled',
  }),
}));
vi.mock('../../shared/platform', () => ({
  getUiLanguage: () => 'vi',
  getAppVersion: () => '0.1.13',
  createBrowserSessionStorage: () => ({
    get: async () => null,
    set: async () => undefined,
    remove: async () => undefined,
    exclusive: (_key: string, fn: () => Promise<unknown>) => fn(),
  }),
  createNativeSessionStorage: () => ({
    get: async () => null,
    set: async () => undefined,
    remove: async () => undefined,
    exclusive: (_key: string, fn: () => Promise<unknown>) => fn(),
  }),
  createBrowserVoiceMedia: () => ({}),
  createBrowserMultipartPort: () => ({}),
  createNativeVoiceMedia: () => ({}),
  createNativeMultipartPort: () => ({}),
  createNativePushToken: () => ({}),
  createSecureStorage: () => ({}),
}));
const config = { apiBaseUrl: 'https://api.test' };
it('keeps public transition getters live through platform composition', async () => {
  const runtime = createPlatformRuntime(config);
  expect(runtime.telemetry.header).toBe('extension/0.1.13');
  let finish!: () => void;
  const pending = runtime.transition(
    'probe',
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(runtime.isTransitioning).toBe(true);
  expect(runtime.activeTransition).toBe('probe');
  finish();
  await pending;
  expect(runtime.isTransitioning).toBe(false);
  expect(runtime.activeTransition).toBeNull();
  runtime.resources.disposeWorkflows();
  runtime.signIn.dispose();
  runtime.recovery.dispose();
});

import { afterEach, expect, it, vi } from 'vitest';
import { createPlatformRuntime } from './platform-runtime';
import { createGuestRuntime } from './guest-runtime';
vi.mock('../config', () => ({ accommodationConfig: { id: 'hotel' } }));
vi.mock('./app-update-port', () => ({
  createNativeUpdatePort: () => ({
    poll: false,
    active: () => false,
    subscribe: () => () => {},
    check: async () => null,
    apply: async () => 'cancelled',
  }),
}));
vi.mock('../../shared/platform', () => ({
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
  nativeMonotonicNow: () => 0,
  createBrowserVoiceMedia: () => ({}),
  createBrowserMultipartPort: () => ({}),
  createNativeVoiceMedia: () => ({}),
  createNativeMultipartPort: () => ({}),
  createNativePushToken: () => ({}),
  createSecureStorage: () => ({}),
  getAppLanguage: () => 'vi',
  appVersion: '0.1.13',
}));
vi.mock('./i18n', () => ({ translateApp: (key: string) => key }));
vi.mock('expo/fetch', () => ({ fetch: (...args: Parameters<typeof fetch>) => fetch(...args) }));
afterEach(() => vi.unstubAllGlobals());
const config = { apiBaseUrl: 'https://api.test' };
it('keeps public transition getters live through platform composition', async () => {
  const runtime = createPlatformRuntime(config);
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
  runtime.signIn.dispose();
  runtime.recovery.dispose();
});
it('uses a separate guest cache and only verifies identity then leaves locally', async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      type: 'GUEST',
      id: 'reservation',
      accommodationId: 'hotel',
      email: null,
      name: null,
      roleCodes: [],
      permissionCodes: [],
      accommodationName: 'Khách sạn Demo',
      roomCode: '304',
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const staff = createPlatformRuntime(config);
  const guest = createGuestRuntime(config);
  staff.sessionStore.getState().establish({
    serverTime: '2026-09-08T22:45:00Z',
    status: 'AUTHENTICATED',
    accessToken: 'staff',
    refreshToken: 'refresh',
    expiresAt: '2030-01-01T00:00:00Z',
    tokenType: 'Bearer',
  });
  await guest.adopt({
    accessToken: 'guest',
    expiresAt: '2030-01-01T00:00:00Z',
    accommodationId: 'hotel',
    reservationId: 'reservation',
  });
  expect(guest.sessionStore).not.toBe(staff.sessionStore);
  expect(guest.queryClient).not.toBe(staff.queryClient);
  expect(guest.sessionStore.getState().credentialKind).toBe('guest');
  await guest.leave();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('/authentication/me');
  expect(staff.sessionStore.getState().session?.accessToken).toBe('staff');
  await guest.dispose();
  staff.signIn.dispose();
  staff.recovery.dispose();
});

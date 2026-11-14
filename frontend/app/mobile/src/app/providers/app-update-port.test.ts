import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({
  platform: { OS: 'android' },
  state: { currentState: 'active', addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  installed: vi.fn(),
  check: vi.fn(),
  apply: vi.fn().mockResolvedValue('started'),
  open: vi.fn().mockResolvedValue(undefined),
  request: vi.fn(),
  iosBuild: vi.fn(),
  listeners: new Map<string, (event: unknown) => void>(),
}));
vi.mock('react-native', () => ({
  Platform: f.platform,
  AppState: f.state,
  Linking: { openURL: f.open },
  NativeModules: { StayFlowAppUpdates: { installed: f.installed, check: f.check, apply: f.apply } },
  NativeEventEmitter: class {
    addListener(name: string, listener: (event: unknown) => void) {
      f.listeners.set(name, listener);
      return { remove: () => f.listeners.delete(name) };
    }
  },
}));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => ({ installedBuild: f.iosBuild }) }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '0.1.12' } } }));
import { createNativeUpdatePort } from './app-update-port';
import type { HttpClient } from '@repo/shared/api';
const client = { request: f.request } as unknown as HttpClient;
const signal = () => new AbortController().signal;
const policy = (platform: 'ANDROID' | 'IOS', build: string, storeUrl: string | null) => ({
  ok: true,
  data: {
    policy: {
      platform,
      version: '0.1.13',
      build,
      notes: 'Release',
      storeUrl,
      published: true,
      revision: 3,
      updatedAt: '2026-11-03T00:00:00Z',
    },
  },
});
const internalTest = 'https://play.google.com/apps/internaltest/4701629027082032595';
beforeEach(() => {
  vi.clearAllMocks();
  f.listeners.clear();
  f.platform.OS = 'android';
  f.state.currentState = 'active';
  f.installed.mockResolvedValue({ build: '3294', playInstalled: false });
  f.iosBuild.mockReturnValue('12.3294');
});

it('a sideloaded Android build learns a newer build from the policy and opens its test link', async () => {
  const port = createNativeUpdatePort(client, () => false);
  f.request.mockResolvedValue(policy('ANDROID', '3300', internalTest));
  const notice = await port.check(signal());
  expect(notice).toEqual({
    id: 'ANDROID:3300',
    version: '0.1.13',
    build: '3300',
    notes: 'Release',
    url: internalTest,
    action: 'store',
  });
  expect(f.request.mock.calls[0]![0]).toBe('/api/configuration/app-updates/public/ANDROID');
  expect(f.check).not.toHaveBeenCalled();
  expect(await port.apply(notice!)).toBe('started');
  expect(f.open).toHaveBeenCalledWith(internalTest);
});

it('compares the installed versionCode, never the marketing version', async () => {
  const port = createNativeUpdatePort(client, () => false);
  f.request.mockResolvedValue(policy('ANDROID', '3294', internalTest));
  expect(await port.check(signal())).toBeNull();
  f.request.mockResolvedValue(policy('ANDROID', '3200', internalTest));
  expect(await port.check(signal())).toBeNull();
});

it('a Play install uses the flexible in-app update when Play offers it, else the listing', async () => {
  f.installed.mockResolvedValue({ build: '3294', playInstalled: true });
  const port = createNativeUpdatePort(client, () => false);
  const progress = vi.fn();
  port.progress!(progress);
  f.request.mockResolvedValue(policy('ANDROID', '3300', null));
  f.check.mockResolvedValue({ action: 'none', build: 3294 });
  expect(await port.check(signal())).toMatchObject({ action: 'store', url: undefined });
  f.check.mockResolvedValue({ action: 'download', build: 3300 });
  const download = await port.check(signal());
  expect(download).toMatchObject({ id: 'ANDROID:3300', action: 'download', build: '3300' });
  f.check.mockResolvedValue({ action: 'downloading', build: 3300, fraction: 0.45 });
  expect(await port.check(signal())).toMatchObject({ action: 'downloading' });
  expect(progress).toHaveBeenLastCalledWith(0.45);
  f.listeners.get('StayFlowAppUpdateProgress')!({ fraction: 0.6 });
  expect(progress).toHaveBeenLastCalledWith(0.6);
  f.check.mockRejectedValue(new Error('Play unavailable'));
  expect(await port.check(signal())).toMatchObject({ action: 'store' });
  expect(await port.apply(download!)).toBe('started');
  expect(f.apply).toHaveBeenCalledWith(3300, false);
  expect(await port.apply({ ...download!, action: 'restart' })).toBe('started');
  expect(f.apply).toHaveBeenLastCalledWith(3300, true);
});

it('an unknown installed build is a failed check, never "up to date"', async () => {
  f.installed.mockRejectedValueOnce(new Error('native'));
  const port = createNativeUpdatePort(client, () => false);
  await expect(port.check(signal())).rejects.toThrow();
  expect(f.request).not.toHaveBeenCalled();
  f.request.mockResolvedValue(policy('ANDROID', '3300', internalTest));
  expect(await port.check(signal())).toMatchObject({ build: '3300' });
  expect(await port.installed!()).toEqual({ version: '0.1.12', build: '3294' });
});

it('iOS compares CFBundleVersion and opens the TestFlight link the backend names', async () => {
  f.platform.OS = 'ios';
  const port = createNativeUpdatePort(client, () => false);
  const beta = 'itms-beta://beta.itunes.apple.com/v1/app/6819527962';
  f.request.mockResolvedValue(policy('IOS', '12.3300', beta));
  const notice = await port.check(signal());
  expect(notice).toMatchObject({ id: 'IOS:12.3300', action: 'store', url: beta });
  expect(await port.apply(notice!)).toBe('started');
  expect(f.open).toHaveBeenCalledWith(beta);
  f.request.mockResolvedValue(policy('IOS', '12.3294', beta));
  expect(await port.check(signal())).toBeNull();
});

it('revalidates publication before opening and never opens an unsafe destination', async () => {
  f.platform.OS = 'ios';
  const port = createNativeUpdatePort(client, () => false);
  f.request.mockResolvedValue(policy('IOS', '13', 'https://apps.apple.com/vn/app/stayflow/id6819527962'));
  const notice = await port.check(signal());
  f.request.mockResolvedValue({ ok: true, data: { policy: null } });
  expect(await port.apply(notice!)).toBe('cancelled');
  f.request.mockResolvedValue(policy('IOS', '13', 'javascript:alert(1)'));
  await expect(port.apply(notice!)).rejects.toThrow('No install destination');
  f.platform.OS = 'android';
  const android = createNativeUpdatePort(client, () => false);
  f.request.mockResolvedValue(policy('ANDROID', '3300', 'itms-beta://beta.itunes.apple.com/v1/app/1'));
  expect(await android.check(signal())).toMatchObject({ url: undefined });
  expect(f.open).not.toHaveBeenCalled();
});

it('never acts while busy or in the background', async () => {
  let busy = true;
  const port = createNativeUpdatePort(client, () => busy);
  const notice = { id: 'ANDROID:3300', build: '3300', action: 'restart' as const };
  expect(await port.apply(notice)).toBe('busy');
  busy = false;
  f.state.currentState = 'background';
  expect(port.active()).toBe(false);
  expect(await port.apply(notice)).toBe('busy');
  expect(f.apply).not.toHaveBeenCalled();
  expect(f.open).not.toHaveBeenCalled();
});

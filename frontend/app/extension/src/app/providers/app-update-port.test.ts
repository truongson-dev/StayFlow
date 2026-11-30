import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({
  manifest: { version: '0.1.12.3294', version_name: '0.1.12' } as Record<string, string>,
  reload: vi.fn(),
  contexts: vi.fn(),
  request: vi.fn(),
  requestUpdateCheck: vi.fn(),
  getSelf: vi.fn() as ReturnType<typeof vi.fn> | undefined,
  stored: {} as Record<string, unknown>,
  storageListeners: [] as ((changes: Record<string, unknown>, area: string) => void)[],
  updateListeners: [] as ((details: { version: string }) => void)[],
}));
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: {
      getManifest: () => f.manifest,
      reload: f.reload,
      getContexts: f.contexts,
      requestUpdateCheck: f.requestUpdateCheck,
      onUpdateAvailable: {
        addListener: (listener: (details: { version: string }) => void) => f.updateListeners.push(listener),
      },
    },
    get management() {
      return f.getSelf ? { getSelf: f.getSelf } : undefined;
    },
    storage: {
      local: {
        get: async (key: string) => ({ [key]: f.stored[key] }),
        set: async (values: Record<string, unknown>) => {
          Object.assign(f.stored, values);
          const changes = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { newValue: value }]));
          f.storageListeners.forEach((listener) => listener(changes, 'local'));
        },
      },
      onChanged: {
        addListener: (listener: (changes: Record<string, unknown>, area: string) => void) =>
          f.storageListeners.push(listener),
        removeListener: (listener: (changes: Record<string, unknown>, area: string) => void) =>
          f.storageListeners.splice(f.storageListeners.indexOf(listener), 1),
      },
    },
  },
}));
import { createExtensionUpdatePort, registerExtensionUpdateEvents } from './app-update-port';
import type { HttpClient } from '@repo/shared/api';
const client = { request: f.request } as unknown as HttpClient;
const signal = () => new AbortController().signal;
const download = 'https://service-server.shrew-krait.ts.net:14002/downloads/stayflow-extension-v0.1.13-rc.1.zip';
const policy = (build: string, storeUrl: string | null = download) => ({
  ok: true,
  data: {
    policy: {
      platform: 'EXTENSION',
      version: '0.1.13',
      build,
      notes: '',
      storeUrl,
      published: true,
      revision: 2,
      updatedAt: '2026-11-03T00:00:00Z',
    },
  },
});
const port = (busy = false, confirm = true) =>
  createExtensionUpdatePort(
    client,
    () => busy,
    () => confirm,
  );
beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  f.manifest = { version: '0.1.12.3294', version_name: '0.1.12' };
  f.getSelf = vi.fn().mockResolvedValue({ installType: 'development' });
  f.stored = {};
  f.storageListeners = [];
  f.updateListeners = [];
  f.requestUpdateCheck.mockResolvedValue({ status: 'update_available', version: '0.1.13' });
  f.contexts.mockResolvedValue([{ contextType: 'BACKGROUND' }, { contextType: 'SIDE_PANEL' }]);
});

it('polls the published policy every 30 minutes and offers an unpacked install the zip guide', async () => {
  const updates = port();
  expect(updates).toMatchObject({ poll: true, pollInterval: 30 * 60_000 });
  f.request.mockResolvedValue(policy('0.1.13.3300'));
  expect(await updates.check(signal())).toEqual({
    id: 'EXTENSION:0.1.13.3300',
    version: '0.1.13',
    build: '0.1.13.3300',
    notes: undefined,
    url: download,
    action: 'guide',
  });
  expect(f.request.mock.calls[0]![0]).toBe('/api/configuration/app-updates/public/EXTENSION');
});

it('compares the manifest build, so the same or an older build is no update', async () => {
  f.request.mockResolvedValue(policy('0.1.12.3294'));
  expect(await port().check(signal())).toBeNull();
  f.request.mockResolvedValue(policy('0.1.12.3200'));
  expect(await port().check(signal())).toBeNull();
  f.manifest = { version: '0.1.12' };
  f.request.mockResolvedValue(policy('0.1.12.3200'));
  expect(await port().check(signal())).toMatchObject({ build: '0.1.12.3200' });
  expect(await port().installed!()).toEqual({ version: '0.1.12', build: '0.1.12' });
});

it('never offers a download that is not HTTPS', async () => {
  f.request.mockResolvedValue(policy('0.1.13.3300', 'http://example.test/x.zip'));
  expect(await port().check(signal())).toMatchObject({ url: undefined });
});

it('a failed read is an error for the monitor to show, not "no update"', async () => {
  f.request.mockRejectedValue(new Error('offline'));
  await expect(port().check(signal())).rejects.toThrow();
});

it('reloads only after the guide, when idle, alone and confirmed', async () => {
  const notice = { id: 'EXTENSION:0.1.13.3300', action: 'guide' as const };
  expect(await port(true).apply(notice)).toBe('busy');
  f.contexts.mockResolvedValue([{ contextType: 'SIDE_PANEL' }, { contextType: 'TAB' }]);
  expect(await port().apply(notice)).toBe('busy');
  f.contexts.mockResolvedValue([{ contextType: 'SIDE_PANEL' }]);
  expect(await port(false, false).apply(notice)).toBe('cancelled');
  expect(await port().apply({ ...notice, action: 'reload' })).toBe('cancelled');
  expect(f.reload).not.toHaveBeenCalled();
  expect(await port().apply(notice)).toBe('started');
  expect(f.reload).toHaveBeenCalledOnce();
});

it('asks Chrome for a store build, then reloads into it once Chrome has downloaded it', async () => {
  f.manifest = { version: '0.1.12', update_url: 'https://clients2.google.com/service/update2/crx' };
  f.getSelf = vi.fn().mockResolvedValue({ installType: 'normal' });
  const store = 'https://chromewebstore.google.com/detail/onhjgcagmopmdihcefepiplgklmdbibm';
  f.request.mockResolvedValue(policy('0.1.13', store));
  registerExtensionUpdateEvents();
  const updates = port();
  const notice = await updates.check(signal());
  expect(notice).toMatchObject({ id: 'EXTENSION:0.1.13', action: 'fetch', url: store });
  // The press only asks Chrome: nothing reloads while the store has not delivered.
  expect(await updates.apply(notice!)).toBe('started');
  expect(f.requestUpdateCheck).toHaveBeenCalledOnce();
  expect(f.reload).not.toHaveBeenCalled();
  expect(await updates.apply({ ...notice!, action: 'reload' })).toBe('cancelled');
  // Chrome's onUpdateAvailable in the background wakes the panel for an immediate recheck.
  vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const recheck = vi.fn();
  const stop = updates.subscribe(recheck);
  f.updateListeners.forEach((listener) => listener({ version: '0.1.13' }));
  await vi.waitFor(() => expect(recheck).toHaveBeenCalledWith(true));
  stop();
  expect(f.storageListeners).toHaveLength(0);
  const ready = await updates.check(signal());
  expect(ready).toMatchObject({ id: 'EXTENSION:0.1.13', action: 'reload' });
  expect(await updates.apply(ready!)).toBe('started');
  expect(f.reload).toHaveBeenCalledOnce();
});

it('keeps asking Chrome while its downloaded build is not newer than the running one', async () => {
  f.manifest = { version: '0.1.12' };
  f.getSelf = vi.fn().mockResolvedValue({ installType: 'normal' });
  f.stored['stayflow.pending-extension-update'] = '0.1.12';
  f.request.mockResolvedValue(policy('0.1.13'));
  expect(await port().check(signal())).toMatchObject({ action: 'fetch' });
});

it('tells the install type from the Web Store update URL when management is unavailable', async () => {
  f.getSelf = undefined;
  f.request.mockResolvedValue(policy('0.1.13.3300'));
  expect(await port().check(signal())).toMatchObject({ action: 'guide' });
  f.manifest = { version: '0.1.12', update_url: 'https://clients2.google.com/service/update2/crx' };
  expect(await port().check(signal())).toMatchObject({ action: 'fetch' });
  f.getSelf = vi.fn().mockRejectedValue(new Error('unavailable'));
  expect(await port().check(signal())).toMatchObject({ action: 'fetch' });
});

it('never reloads an unpacked install into a store download', async () => {
  f.stored['stayflow.pending-extension-update'] = '0.1.13.3300';
  f.request.mockResolvedValue(policy('0.1.13.3300'));
  expect(await port().check(signal())).toMatchObject({ action: 'guide' });
});

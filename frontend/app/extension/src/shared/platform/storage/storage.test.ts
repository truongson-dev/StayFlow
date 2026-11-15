import { afterEach, expect, it, vi } from 'vitest';
const transient = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), remove: vi.fn() }));
const api = vi.hoisted(() => ({
  access: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
  add: vi.fn(),
  off: vi.fn(),
}));
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      session: transient,
      local: { setAccessLevel: api.access, get: api.get, set: api.set, remove: api.remove },
      onChanged: { addListener: api.add, removeListener: api.off },
    },
  },
}));
import { createBrowserSessionStorage, createBrowserTransientStorage } from './index';
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
it('restricts storage to trusted contexts before reading or writing, never using sync storage', async () => {
  api.access.mockResolvedValue(undefined);
  api.get.mockResolvedValue({ key: 'saved' });
  const storage = createBrowserSessionStorage();
  expect(await storage.get('key')).toBe('saved');
  await storage.set('key', 'new');
  await storage.remove('key');
  expect(api.access).toHaveBeenCalledExactlyOnceWith({ accessLevel: 'TRUSTED_CONTEXTS' });
  expect(api.access.mock.invocationCallOrder[0]).toBeLessThan(api.get.mock.invocationCallOrder[0]!);
  expect(api.set).toHaveBeenCalledWith({ key: 'new' });
  expect(api.remove).toHaveBeenCalledWith('key');
});
it('does not access credentials when access restrictions fail, and allows retry', async () => {
  api.access.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(undefined);
  api.get.mockResolvedValue({});
  const storage = createBrowserSessionStorage();
  await expect(storage.get('key')).rejects.toThrow('unavailable');
  expect(api.get).not.toHaveBeenCalled();
  expect(await storage.get('key')).toBeNull();
});
it('holds a browser lock across the entire async exchange and filters storage change events', async () => {
  const request = vi.fn(async (_key: string, fn: () => Promise<number>) => fn());
  vi.stubGlobal('navigator', { locks: { request } });
  const storage = createBrowserSessionStorage();
  expect(await storage.exclusive('scope', async () => 42)).toBe(42);
  expect(request).toHaveBeenCalledWith('scope', expect.any(Function));
  const callback = vi.fn();
  const stop = storage.subscribe!('key', callback);
  const changed = api.add.mock.calls[0]![0];
  changed({ other: {} }, 'local');
  changed({ key: {} }, 'sync');
  expect(callback).not.toHaveBeenCalled();
  changed({ key: {} }, 'local');
  expect(callback).toHaveBeenCalledTimes(1);
  stop();
  expect(api.off).toHaveBeenCalledWith(changed);
});

it('uses only session storage for transient caches', async () => {
  transient.get.mockResolvedValue({ key: 'rows' });
  const storage = createBrowserTransientStorage();
  expect(await storage.get('key')).toBe('rows');
  await storage.set('key', 'new');
  await storage.remove('key');
  expect(transient.set).toHaveBeenCalledWith({ key: 'new' });
  expect(transient.remove).toHaveBeenCalledWith('key');
  expect(api.get).not.toHaveBeenCalled();
  expect(api.set).not.toHaveBeenCalled();
});

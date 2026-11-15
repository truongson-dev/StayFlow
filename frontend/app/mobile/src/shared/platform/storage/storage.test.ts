import { expect, it, vi } from 'vitest';
const native = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), remove: vi.fn() }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: native.get,
  setItemAsync: native.set,
  deleteItemAsync: native.remove,
}));
import { createSecureStorage, createNativeSessionStorage } from './index';

it('preserves absent identity and propagates native storage failure to its owner', async () => {
  native.get.mockResolvedValue(null);
  native.set.mockRejectedValue(new Error('storage unavailable'));
  const storage = createSecureStorage();
  expect(await storage.get('deviceId')).toBeNull();
  await expect(storage.set('deviceId', 'stable-id')).rejects.toThrow('storage unavailable');
  await storage.remove('deviceId');
  expect(native.remove).toHaveBeenCalledWith('deviceId');
});

it('serializes session storage operations across native runtime instances and releases after failure', async () => {
  const a = createNativeSessionStorage(),
    b = createNativeSessionStorage();
  let release!: () => void;
  const first = a.exclusive(
    'session',
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  await vi.waitFor(() => expect(release).toBeTypeOf('function'));
  const second = vi.fn(async () => 2);
  const waiting = b.exclusive('session', second);
  await Promise.resolve();
  expect(second).not.toHaveBeenCalled();
  release();
  await first;
  expect(await waiting).toBe(2);
  await expect(
    a.exclusive('session', async () => {
      throw new Error('failure');
    }),
  ).rejects.toThrow('failure');
  expect(await b.exclusive('session', async () => 3)).toBe(3);
});

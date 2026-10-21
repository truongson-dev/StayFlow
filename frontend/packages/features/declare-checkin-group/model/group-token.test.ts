import { describe, expect, it } from 'vitest';
import type { StoragePort } from '@repo/shared/platform';
import { createCheckinGroupTokenStore } from './group-token';

const memoryStorage = () => {
  const values = new Map<string, string>();
  const storage: StoragePort = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    remove: async (key) => void values.delete(key),
  };
  return { values, storage };
};

describe('check-in group token store', () => {
  it('does not let an older tab overwrite the selected group while updating expiry', async () => {
    const { values, storage } = memoryStorage();
    const older = createCheckinGroupTokenStore(storage);
    const newer = createCheckinGroupTokenStore(storage);
    await older.remember('hotel', 'older-token');
    await Promise.all([
      newer.remember('hotel', 'newer-token'),
      older.updateExpiry('hotel', 'older-token', '2099-01-01T00:00:00Z'),
    ]);
    expect(await newer.recall('hotel')).toBe('newer-token');
    expect([...values.values()]).toEqual([JSON.stringify({ token: 'newer-token', expiresAt: null })]);
  });
  it('keeps writes ordered across stores sharing an asynchronous storage adapter', async () => {
    const { values, storage } = memoryStorage();
    const first = createCheckinGroupTokenStore(storage);
    const second = createCheckinGroupTokenStore(storage);
    await Promise.all([first.remember('hotel', 'first'), first.forget('hotel'), second.remember('hotel', 'last')]);
    expect(await second.recall('hotel')).toBe('last');
    expect(values.size).toBe(1);
  });
  it('keeps only the token and its expiry per accommodation', async () => {
    const { values, storage } = memoryStorage();
    const store = createCheckinGroupTokenStore(storage, () => Date.parse('2026-09-25T00:00:00Z'));
    await store.remember('hotel-1', 'token-1', '2026-10-01T17:00:00Z');
    expect(await store.recall('hotel-1')).toBe('token-1');
    expect(await store.recall('hotel-2')).toBeNull();
    expect([...values.entries()]).toEqual([
      ['stayflow-guest:checkin-group:hotel-1', JSON.stringify({ token: 'token-1', expiresAt: '2026-10-01T17:00:00Z' })],
    ]);
    await store.forget('hotel-1');
    expect(values.size).toBe(0);
  });

  it('drops expired and malformed records', async () => {
    const { values, storage } = memoryStorage();
    const store = createCheckinGroupTokenStore(storage, () => Date.parse('2026-09-25T00:00:00Z'));
    await store.remember('hotel-1', 'token-1', '2026-09-24T00:00:00Z');
    expect(await store.recall('hotel-1')).toBeNull();
    values.set('stayflow-guest:checkin-group:hotel-2', '{not json');
    expect(await store.recall('hotel-2')).toBeNull();
    values.set('stayflow-guest:checkin-group:hotel-3', JSON.stringify({ token: '', expiresAt: null }));
    expect(await store.recall('hotel-3')).toBeNull();
    expect(values.size).toBe(0);
    await expect(store.remember('hotel-1', 'x'.repeat(129))).rejects.toThrow();
  });
});

it('conditional removal cannot erase a newer declaration chosen in another tab', async () => {
  const { storage } = memoryStorage();
  const old = createCheckinGroupTokenStore(storage);
  const newer = createCheckinGroupTokenStore(storage);
  await old.remember('hotel', 'older-token');
  await newer.remember('hotel', 'newer-token');
  await old.forget('hotel', 'older-token');
  expect(await newer.recall('hotel')).toBe('newer-token');
});
it('reports a refused or silently ineffective credential removal rather than claiming success', async () => {
  const { storage } = memoryStorage();
  const store = createCheckinGroupTokenStore(storage);
  await store.remember('hotel', 'token');
  storage.remove = async () => {
    throw new Error('Storage blocked');
  };
  await expect(store.forget('hotel', 'token')).rejects.toThrow('Storage blocked');
  expect(await store.recall('hotel')).toBe('token');
  storage.remove = async () => undefined;
  await expect(store.forget('hotel', 'token')).rejects.toThrow('not removed');
  expect(await store.recall('hotel')).toBe('token');
});

import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { StoragePort } from '@repo/shared/platform';
import { createCheckinGroupRuntime } from './checkin-group-runtime';

const memoryStorage = () => {
  const values = new Map<string, string>();
  const storage: StoragePort = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    remove: async (key) => void values.delete(key),
  };
  return { values, storage };
};
const created = { groupId: 'group-1', code: 'AB12CD', groupToken: 'token-1' };

describe('check-in group runtime', () => {
  it('creates without a token, then sends only the group token and stores nothing else', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({}));
    const { values, storage } = memoryStorage();
    const runtime = createCheckinGroupRuntime({
      baseUrl: 'https://guest.example',
      accommodationId: 'hotel',
      fetcher: (input, init) => fetcher(String(input), init),
      storage,
    });
    await runtime.restore();
    expect(runtime.getState()).toEqual({ status: 'none' });
    await runtime.publicClient.request('/api/public', z.unknown());
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).has('x-group-token')).toBe(false);
    await runtime.adopt(created);
    const state = runtime.getState();
    if (state.status !== 'active') throw new Error('expected an active scope');
    await state.client.request('/api/me', z.unknown());
    const headers = new Headers(fetcher.mock.calls[1]?.[1]?.headers);
    expect(headers.get('x-group-token')).toBe('token-1');
    expect(headers.has('authorization')).toBe(false);
    expect(fetcher.mock.calls[1]?.[1]?.cache).toBe('no-store');
    await runtime.rememberExpiry('2099-01-01T00:00:00Z');
    expect([...values.values()]).toEqual([JSON.stringify({ token: 'token-1', expiresAt: '2099-01-01T00:00:00Z' })]);
    runtime.dispose();
  });

  it('restores a stored token in a new scope and forgets it when the backend refuses it', async () => {
    const { values, storage } = memoryStorage();
    await createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId: 'hotel', storage }).adopt(
      created,
    );
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 'GUEST_UNAUTHENTICATED' }, { status: 401 }));
    const runtime = createCheckinGroupRuntime({
      baseUrl: 'https://guest.example',
      accommodationId: 'hotel',
      fetcher: (input, init) => fetcher(String(input), init),
      storage,
    });
    await runtime.restore();
    const state = runtime.getState();
    if (state.status !== 'active') throw new Error('expected an active scope');
    const result = await state.client.request('/api/me', z.unknown());
    expect(result).toMatchObject({ ok: false, error: { kind: 'aborted' } });
    expect(runtime.getState()).toEqual({ status: 'none', lost: true });
    expect(values.size).toBe(0);
    await expect(state.client.request('/api/me', z.unknown())).resolves.toMatchObject({ ok: false });
    expect(fetcher).toHaveBeenCalledTimes(1);
    runtime.dispose();
  });

  it('keeps separate tokens per accommodation and clears the old scope on forget', async () => {
    const { values, storage } = memoryStorage();
    const runtime = createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId: 'hotel', storage });
    await runtime.adopt(created);
    const state = runtime.getState();
    if (state.status !== 'active') throw new Error('expected an active scope');
    runtime.queryClient.setQueryData(['checkin-group', state.scope, 'hotel', 'own'], { people: [] });
    await runtime.forget();
    expect(runtime.queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(runtime.getState()).toEqual({ status: 'none', lost: false });
    expect(values.size).toBe(0);
    runtime.dispose();
  });
});

it('manual deletion drops only this declaration credential and private scope without calling the backend', async () => {
  const { values, storage } = memoryStorage();
  const other = createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId: 'other', storage });
  await other.adopt({ ...created, groupToken: 'other-token' });
  values.set('stayflow-guest:language', 'ko');
  values.set('stayflow-guest:theme', 'dark');
  values.set('stayflow-guest:terms-acknowledgment', 'acknowledged');
  const fetcher = vi.fn<typeof fetch>();
  const runtime = createCheckinGroupRuntime({
    baseUrl: 'https://guest.example',
    accommodationId: 'hotel',
    storage,
    fetcher: (input, init) => fetcher(String(input), init),
  });
  await runtime.adopt(created);
  const state = runtime.getState();
  if (state.status !== 'active') throw new Error('Expected active');
  runtime.queryClient.setQueryData(['checkin-group', state.scope, 'hotel', 'own'], {
    people: [{ fullName: 'Fixture Guest' }],
  });
  await runtime.forget();
  expect(runtime.getState()).toEqual({ status: 'none', lost: false });
  expect(runtime.queryClient.getQueryData(['checkin-group', state.scope, 'hotel', 'own'])).toBeUndefined();
  expect(values.has('stayflow-guest:checkin-group:hotel')).toBe(false);
  expect(values.has('stayflow-guest:checkin-group:other')).toBe(true);
  expect(values.get('stayflow-guest:language')).toBe('ko');
  expect(values.get('stayflow-guest:theme')).toBe('dark');
  expect(values.get('stayflow-guest:terms-acknowledgment')).toBe('acknowledged');
  expect(fetcher).not.toHaveBeenCalled();
  const reopened = createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId: 'hotel', storage });
  await reopened.restore();
  expect(reopened.getState()).toEqual({ status: 'none' });
  runtime.dispose();
  other.dispose();
  reopened.dispose();
});
it('retains the QR scope and cached people on storage failure, and allows a later successful deletion', async () => {
  const { values, storage } = memoryStorage();
  const runtime = createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId: 'hotel', storage });
  await runtime.adopt(created);
  const state = runtime.getState();
  if (state.status !== 'active') throw new Error('Expected active');
  runtime.queryClient.setQueryData(['checkin-group', state.scope, 'hotel', 'own'], { people: ['fixture'] });
  storage.remove = async () => {
    throw new Error('Storage blocked');
  };
  await expect(runtime.forget()).rejects.toThrow('Storage blocked');
  expect(runtime.getState()).toBe(state);
  expect(runtime.queryClient.getQueryData(['checkin-group', state.scope, 'hotel', 'own'])).toEqual({
    people: ['fixture'],
  });
  storage.remove = async (key) => void values.delete(key);
  await runtime.forget();
  expect(runtime.getState()).toEqual({ status: 'none', lost: false });
  runtime.dispose();
});
it('revokes refused credentials in memory even when automatic cleanup cannot access storage', async () => {
  const { storage } = memoryStorage();
  const runtime = createCheckinGroupRuntime({
    baseUrl: 'https://guest.example',
    accommodationId: 'hotel',
    storage,
    fetcher: async () => Response.json({}, { status: 401 }),
  });
  await runtime.adopt(created);
  const state = runtime.getState();
  if (state.status !== 'active') throw new Error('Expected active');
  storage.remove = async () => {
    throw new Error('Storage blocked');
  };
  await state.client.request('/api/me', z.unknown());
  expect(runtime.getState()).toEqual({ status: 'none', lost: true });
  runtime.dispose();
});

it('an in-flight old deletion cannot revoke a newly adopted declaration scope', async () => {
  const { values, storage } = memoryStorage();
  const runtime = createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId: 'hotel', storage });
  await runtime.adopt(created);
  let release!: () => void;
  let removing!: () => void;
  const started = new Promise<void>((resolve) => {
    removing = resolve;
  });
  storage.remove = async (key) => {
    removing();
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    values.delete(key);
  };
  const deletion = runtime.forget();
  await started;
  const adopted = runtime.adopt({ ...created, groupToken: 'newer-token' });
  const newState = runtime.getState();
  release();
  await Promise.all([deletion, adopted]);
  expect(runtime.getState()).toBe(newState);
  expect(newState.status).toBe('active');
  expect(JSON.parse(values.get('stayflow-guest:checkin-group:hotel')!)).toMatchObject({ token: 'newer-token' });
  runtime.dispose();
});

it('shows a new declaration only once its preload has read it, keeping the credential meanwhile', async () => {
  const { values, storage } = memoryStorage();
  const runtime = createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId: 'hotel', storage });
  await runtime.restore();
  let release!: () => void;
  const read = new Promise<void>((resolve) => {
    release = resolve;
  });
  const preloaded: string[] = [];
  const adopted = runtime.adopt(created, async ({ scope }) => {
    preloaded.push(scope);
    await read;
  });
  await vi.waitFor(() => expect(values.get('stayflow-guest:checkin-group:hotel')).toContain('token-1'));
  expect(runtime.getState()).toEqual({ status: 'none' });
  release();
  await adopted;
  const state = runtime.getState();
  if (state.status !== 'active') throw new Error('Expected active');
  expect(preloaded).toEqual([state.scope]);
  runtime.dispose();
});
it('never shows a new declaration whose preload is refused', async () => {
  const { storage } = memoryStorage();
  const runtime = createCheckinGroupRuntime({
    baseUrl: 'https://guest.example',
    accommodationId: 'hotel',
    storage,
    fetcher: async () => Response.json({}, { status: 401 }),
  });
  await runtime.restore();
  await runtime.adopt(created, ({ client }) => client.request('/api/me', z.unknown()));
  expect(runtime.getState()).toEqual({ status: 'none', lost: true });
  runtime.dispose();
});

it('matching credential removal clears the same declaration in another tab without touching newer or other-hotel scopes', async () => {
  const { storage } = memoryStorage();
  const listeners = new Map<string, Set<(old: string | null, next: string | null) => void>>();
  const subscribeStorage = (key: string, listener: (old: string | null, next: string | null) => void) => {
    const set = listeners.get(key) ?? new Set();
    set.add(listener);
    listeners.set(key, set);
    return () => {
      set.delete(listener);
    };
  };
  const make = (accommodationId: string) =>
    createCheckinGroupRuntime({ baseUrl: 'https://guest.example', accommodationId, storage, subscribeStorage });
  const same = make('hotel'),
    newer = make('hotel'),
    other = make('other');
  await same.adopt(created);
  await newer.adopt({ ...created, groupToken: 'newer' });
  await other.adopt(created);
  const sameState = same.getState(),
    newState = newer.getState(),
    otherState = other.getState();
  if (sameState.status !== 'active') throw new Error('Expected active');
  same.queryClient.setQueryData(['checkin-group', sameState.scope, 'hotel', 'own'], { people: ['fixture'] });
  const key = 'stayflow-guest:checkin-group:hotel';
  for (const listener of [...listeners.get(key)!])
    listener(JSON.stringify({ token: 'different', expiresAt: null }), null);
  expect(same.getState()).toBe(sameState);
  for (const listener of [...listeners.get(key)!])
    listener(
      JSON.stringify({ token: 'token-1', expiresAt: null }),
      JSON.stringify({ token: 'newer', expiresAt: null }),
    );
  expect(same.getState()).toBe(sameState);
  for (const listener of [...listeners.get(key)!])
    listener(JSON.stringify({ token: 'token-1', expiresAt: null }), null);
  expect(same.getState()).toEqual({ status: 'none', lost: false });
  expect(same.queryClient.getQueryCache().getAll()).toHaveLength(0);
  expect(newer.getState()).toBe(newState);
  expect(other.getState()).toBe(otherState);
  same.dispose();
  newer.dispose();
  other.dispose();
  expect([...listeners.values()].every((set) => set.size === 0)).toBe(true);
});

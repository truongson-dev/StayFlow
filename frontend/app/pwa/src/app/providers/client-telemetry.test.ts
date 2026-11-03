import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CLIENT_HEADER, createClientTelemetry } from '@repo/shared/api';
import type { StoragePort } from '@repo/shared/platform';
import { createCheckinGroupRuntime } from './checkin-group-runtime';
import { createGuestRuntime } from './guest-runtime';

const baseUrl = 'https://guest.example';
const identity = {
  type: 'GUEST' as const,
  id: 'reservation',
  accommodationId: 'hotel',
  email: null,
  name: null,
  roleCodes: [],
  permissionCodes: [],
  accommodationName: 'Khách sạn Demo',
  roomCode: '304',
};
const token = `e30.${btoa(JSON.stringify({ sub: identity.id, subject_type: 'GUEST', exp: 4102444800 })).replace(/=/g, '')}.c2ln`;
const created = { groupId: 'group-1', code: 'AB12CD', groupToken: 'token-1' };

// The runtime reports process steps through the tab's storage and the browser's online event, which node lacks.
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('guest PWA client telemetry', () => {
  it('names the PWA and the release baked in from package.json, once per tab', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '0.1.13');
    const { pwaTelemetry } = await import('./client-telemetry');
    expect(pwaTelemetry(baseUrl).header).toBe('pwa/0.1.13');
    expect(pwaTelemetry(baseUrl)).toBe(pwaTelemetry(baseUrl));
  });

  it('puts the header on the device-session exchange and on every stay operation', async () => {
    const seen: (string | null)[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
      return Response.json(identity);
    };
    const telemetry = createClientTelemetry({ app: 'pwa', version: '0.1.13', baseUrl, fetcher });
    const runtime = createGuestRuntime({ baseUrl, fetcher, telemetry, subscribeOnline: () => () => undefined });
    await runtime.adoptQr(`#access_token=${token}`);
    await runtime.operations().dependencies.client.request('/api/task/test', z.unknown());
    expect(seen).toEqual(['pwa/0.1.13', 'pwa/0.1.13']);
    await runtime.dispose();
  });

  it('puts the header on check-in group requests with and without the group token', async () => {
    const seen: (string | null)[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
      return Response.json({});
    };
    const values = new Map<string, string>();
    const storage: StoragePort = {
      get: async (key) => values.get(key) ?? null,
      set: async (key, value) => void values.set(key, value),
      remove: async (key) => void values.delete(key),
    };
    const runtime = createCheckinGroupRuntime({
      baseUrl,
      accommodationId: 'hotel',
      fetcher,
      storage,
      telemetry: createClientTelemetry({ app: 'pwa', version: '0.1.13', baseUrl, fetcher }),
    });
    await runtime.restore();
    await runtime.publicClient.request('/api/public', z.unknown());
    await runtime.adopt(created);
    const state = runtime.getState();
    if (state.status !== 'active') throw new Error('expected an active scope');
    await state.client.request('/api/me', z.unknown());
    expect(seen).toEqual(['pwa/0.1.13', 'pwa/0.1.13']);
    runtime.dispose();
  });
});

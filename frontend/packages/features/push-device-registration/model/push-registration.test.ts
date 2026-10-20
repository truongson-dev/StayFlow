import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import type { PushTokenPort, StoragePort } from '@repo/shared/platform';
import { createPushDeviceRegistration } from './push-registration';
import { pushTokenSchema } from '../api/push-api';
function fixture(
  waitForCredentials?: (signal: AbortSignal) => Promise<void>,
  getLanguage?: () => 'vi' | 'en' | 'ko',
  canRegister?: () => boolean,
) {
  const saved = new Map<string, string>();
  const storage: StoragePort = {
    get: async (key) => saved.get(key) ?? null,
    set: async (key, value) => {
      saved.set(key, value);
    },
    remove: async (key) => {
      saved.delete(key);
    },
  };
  let listener: ((token: string) => void) | undefined;
  const unsubscribe = vi.fn(() => {
    listener = undefined;
  });
  const tokens: PushTokenPort = {
    getToken: vi.fn(async () => 'initial-native-token-value'),
    subscribe: (handler) => {
      listener = handler;
      return unsubscribe;
    },
  };
  const fetcher = vi.fn<typeof fetch>(async (_url, init) =>
    init?.method === 'PUT' ? Response.json({ id: 'id', deviceId: 'stable-id', active: true }) : new Response(''),
  );
  const dependencies = {
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    accommodationId: 'a',
    storage,
    tokens,
    createDeviceId: vi.fn(() => 'stable-id'),
    onError: vi.fn(),
    waitForCredentials,
    getLanguage,
    canRegister,
  };
  return {
    ...dependencies,
    saved,
    fetcher,
    unsubscribe,
    rotate: (token: string) => listener?.(token),
    registration: createPushDeviceRegistration(dependencies),
  };
}
describe('native push registration', () => {
  it('persists only device ID; rotation PUT completes before revoke using same ID', async () => {
    const { registration, fetcher, rotate, saved, unsubscribe } = fixture();
    await registration.register();
    rotate('rotated-native-token-value');
    // allow rotation to start; revoke waits its response before POST
    await Promise.resolve();
    await Promise.resolve();
    await registration.revoke();
    expect([...saved.values()]).toEqual(['stable-id']);
    expect(fetcher.mock.calls.at(-1)?.[0]).toMatch(/stable-id\/revoke$/);
    expect(unsubscribe).toHaveBeenCalled();
  });
  it('revoke during native token acquisition prevents late registration', async () => {
    const { registration, tokens, fetcher } = fixture();
    let resolveToken: ((token: string) => void) | undefined;
    vi.mocked(tokens.getToken).mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveToken = resolve;
        }),
    );
    const registering = registration.register();
    await Promise.resolve();
    const revoking = registration.revoke();
    resolveToken?.('initial-native-token-value');
    await expect(registering).rejects.toMatchObject({ name: 'AbortError' });
    await revoking;
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not hide revoke failure and permits retry before auth clear', async () => {
    const { registration, fetcher } = fixture();
    await registration.register();
    fetcher.mockResolvedValueOnce(new Response('', { status: 500 }));
    await expect(registration.revoke()).rejects.toThrow();
    await expect(registration.revoke()).resolves.toBeUndefined();
  });
  it('revoke interrupts a hung native token getter without waiting for platform completion', async () => {
    const { registration, tokens, fetcher } = fixture();
    vi.mocked(tokens.getToken).mockImplementation(() => new Promise<string>(() => undefined));
    const pending = registration.register();
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await Promise.resolve();
    await registration.revoke();
    await rejected;
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('revoke interrupts a hung PUT and sends revoke before returning', async () => {
    const { registration, fetcher } = fixture();
    fetcher.mockImplementationOnce(async () => new Promise<Response>(() => undefined));
    const pending = registration.register();
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
    await registration.revoke();
    await rejected;
    expect(fetcher.mock.calls.at(-1)?.[0]).toMatch(/\/revoke$/);
  });
  it('coalesces unsent native token changes while credential rotation is pending', async () => {
    let refreshing = false;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { registration, fetcher, rotate } = fixture(() => (refreshing ? gate : Promise.resolve()));
    await registration.register();
    refreshing = true;
    rotate('first-rotated-native-token');
    rotate('latest-rotated-native-token');
    await Promise.resolve();
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(1);
    refreshing = false;
    release?.();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ token: 'latest-rotated-native-token' }));
    await registration.revoke();
  });
  it('sends the in-app language and re-registers with the new one after a switch', async () => {
    let language: 'vi' | 'en' | 'ko' = 'ko';
    const { registration, fetcher } = fixture(undefined, () => language);
    await registration.register();
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ token: 'initial-native-token-value', language: 'ko' }),
    );
    language = 'en';
    await registration.register();
    expect(fetcher.mock.calls[1]?.[0]).toBe(fetcher.mock.calls[0]?.[0]);
    expect(fetcher.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({ token: 'initial-native-token-value', language: 'en' }),
    );
    await registration.revoke();
  });
  it('keeps the token-only body when the app supplies no language', async () => {
    const { registration, fetcher } = fixture();
    await registration.register();
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ token: 'initial-native-token-value' }));
    await registration.revoke();
  });
  it('rejects Expo service tokens and backend-invalid native tokens', () => {
    expect(pushTokenSchema.safeParse('ExpoPushToken[aaaaaaaaaaaaaaaaaaaaa]').success).toBe(false);
    expect(pushTokenSchema.safeParse('short').success).toBe(false);
    expect(pushTokenSchema.safeParse('has whitespace in a long token').success).toBe(false);
    expect(pushTokenSchema.safeParse('native-fcm-device-token-value').success).toBe(true);
  });
});

it('holds rotations during pending and failed admission and sends only the newest token on readmission', async () => {
  let allowed = true;
  const f = fixture(undefined, undefined, () => allowed);
  await f.registration.register();
  allowed = false;
  f.rotate('pending-recheck-native-token');
  await Promise.resolve();
  f.rotate('failed-recheck-native-token');
  await Promise.resolve();
  await Promise.resolve();
  expect(f.fetcher).toHaveBeenCalledTimes(1);
  allowed = true;
  await f.registration.register();
  expect(f.fetcher).toHaveBeenCalledTimes(2);
  expect(f.fetcher.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ token: 'failed-recheck-native-token' }));
  await f.registration.revoke();
});

it('rechecks admission after waiting for credentials and preserves the held rotation', async () => {
  let allowed = true;
  let release: (() => void) | undefined;
  let credentials: Promise<void> = Promise.resolve();
  const waiting = vi.fn(() => credentials);
  const f = fixture(waiting, undefined, () => allowed);
  await f.registration.register();
  credentials = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.rotate('latest-held-native-token');
  await vi.waitFor(() => expect(waiting).toHaveBeenCalledTimes(2));
  allowed = false;
  release?.();
  await Promise.resolve();
  await Promise.resolve();
  expect(f.fetcher).toHaveBeenCalledTimes(1);
  allowed = true;
  await f.registration.register();
  expect(f.fetcher).toHaveBeenCalledTimes(2);
  expect(f.fetcher.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ token: 'latest-held-native-token' }));
  await f.registration.revoke();
});

it('coalesces admission retries without another PUT when the latest token and language are already registered', async () => {
  const f = fixture();
  await f.registration.register();
  await f.registration.register();
  expect(f.fetcher).toHaveBeenCalledTimes(1);
  f.rotate('latest-rotation-native-token');
  await f.registration.register();
  expect(f.fetcher).toHaveBeenCalledTimes(2);
  expect(f.fetcher.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ token: 'latest-rotation-native-token' }));
  await f.registration.revoke();
});

it('uses a fresh native getter when no rotation event was received and ignores repeated copies of a rotation', async () => {
  const f = fixture();
  await f.registration.register();
  vi.mocked(f.tokens.getToken).mockResolvedValue('fresh-native-getter-token');
  await f.registration.register();
  expect(f.fetcher.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ token: 'fresh-native-getter-token' }));
  f.rotate('latest-native-rotation-token');
  await f.registration.register();
  f.rotate('latest-native-rotation-token');
  await f.registration.register();
  expect(f.fetcher).toHaveBeenCalledTimes(3);
  await f.registration.revoke();
});

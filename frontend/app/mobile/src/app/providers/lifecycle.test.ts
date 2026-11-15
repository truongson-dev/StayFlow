import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiRequestError } from '@repo/shared/api';
vi.mock('react-native', () => ({ AppState: {} }));
import { createAppRuntime } from './runtime';
import { createCommunicationRuntime, type CommunicationPlatform, type ChannelAdmission } from './communication-runtime';
import { createScopedOperations } from './scoped-operations';

const tokens = {
  status: 'AUTHENTICATED' as const,
  accessToken: 'access-one',
  refreshToken: 'refresh-one',
  expiresAt: '2030-01-01T00:00:00Z',
  serverTime: '2029-12-31T23:45:00Z',
  tokenType: 'Bearer',
};
const config = { apiBaseUrl: 'https://api.test' };
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const media = () => ({
  connect: vi.fn(async () => undefined),
  disconnect: vi.fn(async () => undefined),
  setTransmitting: vi.fn(async () => undefined),
});
const multipart = { build: async () => new FormData() };
// Unit tests never reach the network; an unexpected SSE request surfaces in runtime.errors at once.
const offlineStream: typeof fetch = async () => {
  throw new TypeError('Unexpected event stream request');
};

describe('headless app resource coordination', () => {
  it('releases the stop-shift transition after network failure and can retry without signing in again', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(
        Response.json({
          id: 'shift',
          staffId: 'staff',
          accommodationId: 'hotel',
          startedAt: '2026-10-13T00:00:00Z',
          expectedEndAt: '2026-10-13T08:00:00Z',
          endedAt: '2026-10-13T04:00:00Z',
        }),
      );
    const runtime = createAppRuntime(config, { fetcher });
    runtime.sessionStore.getState().establish(tokens);
    const scope = runtime.getSessionScope();
    const operations = createScopedOperations(runtime, 'hotel', multipart);
    try {
      await expect(operations.stopWorkShift()).rejects.toBeDefined();
      expect(runtime.getTransition()).toBeNull();
      expect(runtime.getSessionScope()).toBe(scope);
      expect(runtime.sessionStore.getState().session).not.toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(1);
      await expect(operations.stopWorkShift()).resolves.toBeDefined();
      expect(runtime.getTransition()).toBeNull();
      expect(runtime.getSessionScope()).toBe(scope);
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
      runtime.queryClient.clear();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
    }
  });
  it('cleans in order with the old bearer and blocks new resources/commands during logout', async () => {
    const events: string[] = [];
    const pending = deferred();
    const runtime = createAppRuntime(config, {
      fetcher: async (_url, init) => {
        events.push(`logout:${new Headers(init?.headers).get('Authorization')}`);
        return new Response(null, { status: 204 });
      },
    });
    runtime.sessionStore.getState().establish(tokens);
    const operations = createScopedOperations(runtime, 'hotel', multipart);
    runtime.resources.register({
      kind: 'push',
      stop: () => {
        events.push('push');
      },
    });
    runtime.resources.register({
      kind: 'voice',
      stop: async () => {
        events.push('voice');
        await pending.promise;
      },
    });
    runtime.resources.register({
      kind: 'stream',
      stop: () => {
        events.push('stream');
      },
    });
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      createMedia: media,
      streamFetch: offlineStream,
    });
    const logout = runtime.signOut.signOut();
    await vi.waitFor(() => expect(events).toEqual(['stream', 'voice']));
    expect(() => communication.channel('hotel', 'channel')).toThrow('transition');
    expect(() => createScopedOperations(runtime, 'hotel', multipart)).toThrow('transition');
    expect(await operations.dependencies.client.request('/must-not-send', z.unknown())).toMatchObject({ ok: false });
    pending.resolve();
    await logout;
    expect(events).toEqual(['stream', 'voice', 'push', 'logout:Bearer access-one']);
    expect(runtime.sessionStore.getState().session).toBeNull();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('invalidates detached channel handles and stale operation clients after scope changes', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const runtime = createAppRuntime(config, { fetcher });
    runtime.sessionStore.getState().establish(tokens);
    const operations = createScopedOperations(runtime, 'hotel', multipart);
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      createMedia: media,
      streamFetch: offlineStream,
    });
    const channel = communication.channel('hotel', 'channel');
    await runtime.resources.cleanup();
    expect(() => channel.voice.join()).toThrow('changed');
    expect(() => channel.startStream()).toThrow('changed');
    runtime.sessionStore.getState().establish({ ...tokens, accessToken: 'another-actor' });
    expect(await operations.dependencies.client.request('/must-not-send', z.unknown())).toMatchObject({ ok: false });
    expect(fetcher).not.toHaveBeenCalled();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('reconnects actual authenticated SSE transport with the rotated bearer', async () => {
    const headers: (string | null)[] = [];
    const streamFetch: typeof fetch = async (_url, init) => {
      headers.push(new Headers(init?.headers).get('Authorization'));
      // Vitest uses Node Response streaming; React Native ambient BodyInit omits streams.
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(': connected\n\n'));
            init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
          },
        }) as unknown as ConstructorParameters<typeof Response>[0],
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    };
    const runtime = createAppRuntime(config, {
      fetcher: async () => Response.json({ ...tokens, accessToken: 'access-two' }),
    });
    runtime.sessionStore.getState().establish(tokens);
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, { createMedia: media, streamFetch });
    const channel = communication.channel('hotel', 'channel');
    channel.startStream();
    await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one']));
    await runtime.refreshSession.refresh();
    await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one', 'Bearer access-two']));
    await channel.dispose();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    expect(runtime.errors).toEqual([]);
  });
  it('keeps a stream the consumer stopped or never opened closed across refresh', async () => {
    const opened: string[] = [];
    const streamFetch: typeof fetch = async (url) => {
      opened.push(new URL(String(url)).pathname);
      throw new TypeError('Unexpected event stream request');
    };
    const runtime = createAppRuntime(config, {
      fetcher: async () => Response.json({ ...tokens, accessToken: 'access-two' }),
    });
    runtime.sessionStore.getState().establish(tokens);
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, { createMedia: media, streamFetch });
    const idle = communication.channel('hotel', 'idle');
    const stopped = communication.channel('hotel', 'stopped');
    stopped.startStream();
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    stopped.stopStream();
    opened.length = 0;
    runtime.errors.length = 0;
    await runtime.refreshSession.refresh();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(opened).toEqual([]);
    expect(runtime.errors).toEqual([]);
    await idle.dispose();
    await stopped.dispose();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('cancels direct catalog writes on cleanup and blocks the old session', async () => {
    let finish: ((response: Response) => void) | undefined;
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const runtime = createAppRuntime(config, { fetcher });
    runtime.sessionStore.getState().establish(tokens);
    const operations = createScopedOperations(runtime, 'hotel', multipart);
    const floors = operations.configureFloor();
    const pending = floors.delete('floor');
    const rejected = expect(pending).rejects.toThrow();
    await vi.waitFor(() => expect(finish).toBeDefined());
    await runtime.resources.cleanup();
    finish?.(
      Response.json({
        id: 'floor',
        accommodationId: 'hotel',
        code: 'F1',
        name: 'Floor',
        sortOrder: 0,
        isActive: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      }),
    );
    await rejected;
    runtime.sessionStore.getState().clear();
    await expect(floors.delete('floor')).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('pauses heartbeat and push rotation through a slow refresh then sends the fresh bearer', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2028-01-01T00:00:00Z'));
    let resolveRefresh!: (response: Response) => void;
    const pendingRefresh = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    let rotateToken: ((token: string) => void) | undefined;
    const requests: { path: string; authorization: string | null }[] = [];
    const session = () => ({
      id: 'voice-id',
      channelId: 'channel',
      staffId: 'staff',
      joinedAt: '2028-01-01T00:00:00Z',
      leftAt: null,
      lastSeenAt: new Date().toISOString(),
    });
    const runtime = createAppRuntime(config, {
      fetcher: async (url, init) => {
        const path = new URL(String(url)).pathname;
        requests.push({ path, authorization: new Headers(init?.headers).get('Authorization') });
        if (path.endsWith('/refresh')) return pendingRefresh;
        if (path.endsWith('/voice/sessions'))
          return Response.json({
            session: session(),
            serverUrl: 'wss://voice.test',
            roomName: 'room',
            participantIdentity: 'staff',
            accessToken: 'media',
            tokenExpiresAt: '2030-01-01T00:00:00Z',
            heartbeatIntervalSeconds: 1,
            leaseSeconds: 60,
          });
        if (path.endsWith('/heartbeat') || path.endsWith('/leave')) return Response.json(session());
        if (path.endsWith('/revoke')) return new Response(null, { status: 200 });
        return Response.json({ id: 'push-id', deviceId: 'device', active: true });
      },
    });
    runtime.sessionStore.getState().establish(tokens);
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      createMedia: media,
      streamFetch: offlineStream,
      push: {
        createDeviceId: () => 'device',
        storage: { get: async () => 'device', set: async () => undefined, remove: async () => undefined },
        tokens: {
          getToken: async () => 'native-fcm-initial-123456789',
          subscribe: (listener) => {
            rotateToken = listener;
            return () => {
              rotateToken = undefined;
            };
          },
        },
      },
    });
    const channel = communication.channel('hotel', 'channel');
    const push = communication.push('hotel');
    try {
      await channel.voice.join();
      await push.register();
      const beforeRefresh = requests.length;
      const refresh = runtime.refreshSession.refresh();
      await Promise.resolve();
      rotateToken?.('native-fcm-rotated-123456789');
      await vi.advanceTimersByTimeAsync(5000);
      expect(requests.slice(beforeRefresh).map((request) => request.path)).toEqual(['/api/authentication/refresh']);
      expect(channel.voice.store.getState().phase).toBe('connected');
      resolveRefresh(Response.json({ ...tokens, accessToken: 'rotated-access' }));
      await refresh;
      await vi.advanceTimersByTimeAsync(0);
      const background = requests.slice(beforeRefresh + 1);
      expect(background.some((request) => request.path.endsWith('/heartbeat'))).toBe(true);
      expect(background.some((request) => request.path.includes('/push/devices/'))).toBe(true);
      expect(background.every((request) => request.authorization === 'Bearer rotated-access')).toBe(true);
      expect(runtime.errors).toEqual([]);
      await channel.dispose();
      await push.revoke();
    } finally {
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      vi.useRealTimers();
    }
  });
});

it.each(['onLeaveRequested', 'onDisconnected'] as const)(
  '%s closes the feature session while transient interruption keeps it joined',
  async (terminalEvent) => {
    const paths: string[] = [];
    const session = {
      id: 'voice-id',
      channelId: 'channel',
      staffId: 'staff',
      joinedAt: new Date().toISOString(),
      leftAt: null,
      lastSeenAt: new Date().toISOString(),
    };
    const runtime = createAppRuntime(config, {
      fetcher: async (url) => {
        const path = new URL(String(url)).pathname;
        paths.push(path);
        if (path.endsWith('/voice/sessions'))
          return Response.json({
            session,
            serverUrl: 'wss://voice.test',
            roomName: 'room',
            participantIdentity: 'staff',
            accessToken: 'media',
            tokenExpiresAt: '2030-01-01T00:00:00Z',
            heartbeatIntervalSeconds: 10,
            leaseSeconds: 60,
          });
        return Response.json({ ...session, leftAt: path.endsWith('/leave') ? new Date().toISOString() : null });
      },
    });
    runtime.sessionStore.getState().establish(tokens);
    let options: Parameters<CommunicationPlatform['createMedia']>[0];
    const adapter = media();
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      streamFetch: offlineStream,
      createMedia: (input) => {
        options = input;
        return adapter;
      },
    });
    const channel = communication.channel('hotel', 'channel', 'Operations');
    try {
      await channel.voice.join();
      await channel.voice.setTransmitting(true);
      expect(options?.channelName).toBe('Operations');
      options?.onBackground?.();
      await vi.waitFor(() =>
        expect(channel.voice.store.getState()).toEqual({ phase: 'connected', transmitting: false, ended: false }),
      );
      expect(paths.some((path) => path.endsWith('/leave'))).toBe(false);
      options?.onReconnecting?.();
      expect(channel.voice.store.getState().phase).toBe('reconnecting');
      options?.onReconnected?.();
      expect(channel.voice.store.getState()).toEqual({ phase: 'connected', transmitting: false, ended: false });
      expect(paths.some((path) => path.endsWith('/leave'))).toBe(false);
      options?.[terminalEvent]?.();
      await vi.waitFor(() => expect(channel.voice.store.getState().phase).toBe('idle'));
      expect(paths.filter((path) => path.endsWith('/leave'))).toHaveLength(1);
      expect(adapter.disconnect).toHaveBeenCalled();
    } finally {
      await channel.dispose();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
    }
  },
);

it('native heartbeat credential ticks refresh through pause/drain then resume with the fresh bearer without JS timers', async () => {
  const events: string[] = [];
  const drain = deferred();
  const runtime = createAppRuntime(config, {
    fetcher: async () => {
      events.push('refresh');
      return Response.json({ ...tokens, accessToken: 'fresh-access', expiresAt: '2030-01-01T00:00:00Z' });
    },
  });
  runtime.sessionStore.getState().establish({ ...tokens, expiresAt: new Date(Date.now() + 30_000).toISOString() });
  let options: Parameters<CommunicationPlatform['createMedia']>[0];
  const adapter = {
    ...media(),
    pauseHeartbeat: vi.fn(async () => {
      events.push('pause');
      await drain.promise;
    }),
    resumeHeartbeat: vi.fn(async () => {
      events.push(`resume:${options?.heartbeat?.getAccessToken()}`);
    }),
  };
  const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
    streamFetch: offlineStream,
    createMedia: (input) => {
      options = input;
      return adapter;
    },
  });
  const channel = communication.channel('hotel', 'channel');
  try {
    const checking = options?.heartbeat?.checkCredentials();
    await vi.waitFor(() => expect(events).toEqual(['pause']));
    drain.resolve();
    await checking;
    expect(events).toEqual(['pause', 'refresh', 'resume:fresh-access']);
    await options?.heartbeat?.checkCredentials();
    expect(events).toHaveLength(3);
  } finally {
    drain.resolve();
    await channel.dispose();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  }
});

it('waits for the missing background access before any BE request or media connection', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const runtime = createAppRuntime(config, { fetcher });
  runtime.sessionStore.getState().establish(tokens);
  const dispose = vi.fn();
  const adapter = {
    ...media(),
    permissions: {
      check: vi.fn(async () => [
        { permission: 'background' as const, status: 'denied' as const, required: true, asked: false },
      ]),
      request: vi.fn(async () => 'denied' as const),
      skip: vi.fn(async () => undefined),
      openSettings: vi.fn(async () => undefined),
      subscribe: () => () => undefined,
    },
    backgroundAccess: {
      check: async () => false,
      request: async () => undefined,
      getState: () => 'required' as const,
      subscribe: () => () => undefined,
      dispose,
    },
  };
  const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
    streamFetch: offlineStream,
    createMedia: () => adapter,
  });
  const channel = communication.channel('hotel', 'channel');
  const joining = channel.voice.join();
  await vi.waitFor(() => expect(channel.voice.store.getState().phase).toBe('permission'));
  expect(channel.voice.permissions.getState().rows).toEqual([
    { permission: 'background', status: 'denied', required: true, asked: false },
  ]);
  expect(fetcher).not.toHaveBeenCalled();
  expect(adapter.connect).not.toHaveBeenCalled();
  await channel.voice.leave();
  await joining;
  expect(channel.voice.store.getState().phase).toBe('idle');
  await channel.dispose();
  expect(dispose).toHaveBeenCalledOnce();
  runtime.signIn.dispose();
  runtime.recovery.dispose();
});

it('keeps mounted screen requests off the network until duty admission is restored', async () => {
  let admitted = false;
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ value: 'business data' }));
  const runtime = createAppRuntime(config, { fetcher });
  runtime.sessionStore.getState().establish(tokens);
  const client = runtime.createScopedClient(runtime.getSessionScope()!, () => admitted);
  expect(await client.request('/private', z.unknown())).toMatchObject({ ok: false });
  expect(fetcher).not.toHaveBeenCalled();
  admitted = true;
  expect(await client.request('/private', z.unknown())).toMatchObject({ ok: true });
  admitted = false;
  expect(await client.request('/private', z.unknown())).toMatchObject({ ok: false });
  expect(fetcher).toHaveBeenCalledOnce();
  runtime.queryClient.clear();
});

describe('a voice the user left on purpose stays left', () => {
  /** A hotel channel on a runtime whose backend counts the voice sessions it is asked to open. */
  function setup(admission?: ChannelAdmission) {
    const joins: string[] = [];
    const backend = { signalSupported: false, rejectTransmission: false };
    const session = {
      id: 'voice-id',
      channelId: 'channel',
      staffId: 'staff',
      joinedAt: new Date().toISOString(),
      leftAt: null,
      lastSeenAt: new Date().toISOString(),
    };
    const runtime = createAppRuntime(config, {
      fetcher: async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (path.endsWith('/transmission') && backend.rejectTransmission)
          return Response.json({ code: 'WORK_SHIFT_REQUIRED', message: 'Shift ended' }, { status: 403 });
        if (path.endsWith('/voice/sessions') && init?.method === 'POST') {
          joins.push(path);
          return Response.json({
            session,
            serverUrl: 'wss://voice.test',
            roomName: 'room',
            participantIdentity: 'staff',
            accessToken: 'media',
            tokenExpiresAt: '2030-01-01T00:00:00Z',
            heartbeatIntervalSeconds: 10,
            backgroundPttSupported: backend.signalSupported,
            leaseSeconds: 60,
          });
        }
        return Response.json({ ...session, leftAt: path.endsWith('/leave') ? new Date().toISOString() : null });
      },
    });
    runtime.sessionStore.getState().establish(tokens);
    const created: NonNullable<Parameters<CommunicationPlatform['createMedia']>[0]>[] = [];
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      streamFetch: offlineStream,
      createMedia: (options) => {
        created.push(options ?? {});
        return media();
      },
    });
    return {
      joins,
      backend,
      created,
      communication,
      /** The resource the app builds again after a foreground resume. */
      rebuilt: () => communication.channel('hotel', 'channel', undefined, admission),
      runtime,
      finish: () => {
        runtime.signIn.dispose();
        runtime.recovery.dispose();
      },
    };
  }

  it.each([
    ['the screen', (f: ReturnType<typeof setup>, channel: ReturnType<typeof f.rebuilt>) => channel.voice.leave()],
    ["the notification's action", (f: ReturnType<typeof setup>) => Promise.resolve(f.created[0]?.onLeaveRequested?.())],
  ])('does not call a leave from %s an ended connection', async (_source, leave) => {
    const f = setup();
    const channel = f.rebuilt();
    await channel.voice.join();
    expect(channel.voice.store.getState().phase).toBe('connected');
    const seen: boolean[] = [];
    channel.voice.store.subscribe((state) => seen.push(state.ended));
    await leave(f, channel);
    await vi.waitFor(() => expect(channel.voice.store.getState().phase).toBe('idle'));
    expect(seen).not.toContain(true);
    expect(channel.voice.store.getState().ended).toBe(false);
    await channel.dispose();
    f.finish();
  });

  it.each(['onDisconnected', 'onBackgroundRevoked'] as const)(
    'calls a connection that %s ended on its own an ended connection',
    async (event) => {
      const f = setup();
      const channel = f.rebuilt();
      await channel.voice.join();
      f.created[0]?.[event]?.();
      await vi.waitFor(() => expect(channel.voice.store.getState().phase).toBe('idle'));
      expect(channel.voice.store.getState().ended).toBe(true);
      await channel.dispose();
      f.finish();
    },
  );

  it('forgets that a connection ended once the user joins again', async () => {
    const f = setup();
    const channel = f.rebuilt();
    await channel.voice.join();
    f.created[0]?.onDisconnected?.();
    await vi.waitFor(() => expect(channel.voice.store.getState().ended).toBe(true));
    await channel.voice.join();
    expect(channel.voice.store.getState()).toMatchObject({ phase: 'connected', ended: false });
    await channel.dispose();
    f.finish();
  });

  it('joins on open when nobody left', async () => {
    const f = setup();
    const channel = f.rebuilt();
    await channel.voice.joinOnOpen();
    expect(f.joins).toHaveLength(1);
    await channel.dispose();
    f.finish();
  });

  it('does not join on open again after "Rời kênh", not even on a resource built afterwards', async () => {
    const f = setup();
    const first = f.rebuilt();
    await first.voice.join();
    await first.voice.leave();
    // The resume disposes the resource and the app builds a new one for the channel still on screen.
    await first.dispose();
    const second = f.rebuilt();
    await second.voice.joinOnOpen();
    expect(f.joins).toHaveLength(1);
    expect(second.voice.store.getState().phase).toBe('idle');
    await second.dispose();
    f.finish();
  });

  it('counts a leave that is still in flight, or failed, as a leave', async () => {
    const f = setup();
    const first = f.rebuilt();
    void first.voice.leave();
    await first.dispose();
    await f.rebuilt().voice.joinOnOpen();
    expect(f.joins).toHaveLength(0);
    f.finish();
  });

  it("counts the notification's own leave action as a leave", async () => {
    const f = setup();
    const first = f.rebuilt();
    f.created[0]?.onLeaveRequested?.();
    await first.dispose();
    await f.rebuilt().voice.joinOnOpen();
    expect(f.joins).toHaveLength(0);
    f.finish();
  });

  it('does not count a revoked battery exemption as a leave: the next open asks again', async () => {
    const f = setup();
    const first = f.rebuilt();
    await first.voice.join();
    f.created[0]?.onBackgroundRevoked?.();
    await vi.waitFor(() => expect(first.voice.store.getState().phase).toBe('idle'));
    await first.dispose();
    await f.rebuilt().voice.joinOnOpen();
    expect(f.joins).toHaveLength(2);
    f.finish();
  });

  it('ends the voice of a resource that was already replaced without touching the new one', async () => {
    const f = setup();
    const first = f.rebuilt();
    await first.dispose();
    const second = f.rebuilt();
    await second.voice.join();
    f.created[0]?.onBackgroundRevoked?.();
    expect(second.voice.store.getState().phase).toBe('connected');
    await second.dispose();
    f.finish();
  });

  it('does not count a teardown the app does for itself as a leave', async () => {
    const f = setup();
    const first = f.rebuilt();
    await first.voice.join();
    await first.dispose();
    await f.rebuilt().voice.joinOnOpen();
    expect(f.joins).toHaveLength(2);
    f.finish();
  });

  it.each([
    ['opening the channel again', (f: ReturnType<typeof setup>) => f.communication.forgetLeave('hotel', 'channel'), 1],
    ['joining it', (f: ReturnType<typeof setup>) => f.rebuilt().voice.join(), 2],
  ])('is undone by %s', async (_name, askToComeBack, joins) => {
    const f = setup();
    await f.rebuilt().voice.leave();
    await askToComeBack(f);
    await f.rebuilt().voice.joinOnOpen();
    expect(f.joins).toHaveLength(joins);
    f.finish();
  });

  it('keeps one channel left while another is not', async () => {
    const f = setup();
    await f.rebuilt().voice.leave();
    await f.communication.channel('hotel', 'other').voice.joinOnOpen();
    expect(f.joins).toHaveLength(1);
    f.finish();
  });
  it('keeps a live voice during a failed duty check, then rebuilds an expired transport only after verification', async () => {
    const verifyAccess = vi.fn().mockResolvedValue(undefined);
    let verified = true;
    const f = setup({ verifyAccess, isVerified: () => verified });
    const channel = f.rebuilt();
    await channel.voice.join();
    verified = false;
    expect(() => channel.voice.setTransmitting(true)).toThrow('Communication is unavailable');
    expect(channel.voice.store.getState().phase).toBe('connected');
    expect(f.joins).toHaveLength(1);
    let finish!: () => void;
    verifyAccess.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    f.created[0]?.onDisconnected?.();
    await vi.waitFor(() => expect(channel.voice.store.getState().phase).toBe('reconnecting'));
    expect(f.joins).toHaveLength(1);
    verified = true;
    finish();
    await vi.waitFor(() => expect(channel.voice.store.getState().phase).toBe('connected'));
    expect(f.joins).toHaveLength(2);
    expect(verifyAccess).toHaveBeenCalledTimes(2);
    await channel.dispose();
    f.finish();
  });

  it('automatically retries duty verification after network failure without reopening the channel', async () => {
    vi.useFakeTimers();
    const verifyAccess = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ApiRequestError({ kind: 'network', message: 'offline' }))
      .mockResolvedValue(undefined);
    const f = setup({ verifyAccess, isVerified: () => true });
    const channel = f.rebuilt();
    await channel.voice.join();
    f.created[0]?.onDisconnected?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(channel.voice.store.getState().phase).toBe('reconnecting');
    expect(f.joins).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(channel.voice.store.getState().phase).toBe('connected');
    expect(f.joins).toHaveLength(2);
    await channel.dispose();
    f.finish();
    vi.useRealTimers();
  });

  it.each(['dispose', 'leave', 'sign out', 'end shift'])(
    'cancels pending automatic voice recovery on %s',
    async (operation) => {
      let finish!: () => void;
      const verifyAccess = vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              finish = resolve;
            }),
        );
      const f = setup({ verifyAccess, isVerified: () => true });
      const channel = f.rebuilt();
      await channel.voice.join();
      f.created[0]?.onDisconnected?.();
      await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
      const stopped =
        operation === 'dispose'
          ? channel.dispose()
          : operation === 'leave'
            ? channel.voice.leave()
            : operation === 'end shift'
              ? f.runtime.resources.cleanupDuty()
              : f.runtime.resources.cleanup();
      finish();
      await stopped;
      expect(f.joins).toHaveLength(1);
      expect(channel.voice.store.getState().phase).toBe('idle');
      await channel.dispose();
      f.finish();
    },
  );
  it('reports a shift rejection from transmission to the same admission owner as joins and streams', async () => {
    const onRejected = vi.fn();
    const f = setup({ verifyAccess: async () => {}, isVerified: () => true, onRejected });
    f.backend.signalSupported = true;
    f.backend.rejectTransmission = true;
    const channel = f.rebuilt();
    await channel.voice.join();
    await expect(channel.voice.setTransmitting(true)).rejects.toMatchObject({ error: { code: 'WORK_SHIFT_REQUIRED' } });
    expect(onRejected).toHaveBeenCalledOnce();
    await channel.dispose();
    f.finish();
  });
});

it('allows only GET during an established recheck and gates all transport methods again at dispatch', async () => {
  const { workspaceRequestAllowed } = await import('../bootstrap/use-workspace-duty');
  let ready = true;
  let mounted = true;
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({}));
  const runtime = createAppRuntime(config, { fetcher });
  runtime.sessionStore.getState().establish(tokens);
  const client = runtime.createScopedClient(runtime.getSessionScope()!, (method) =>
    workspaceRequestAllowed(method, ready, mounted),
  );
  ready = false;
  expect(await client.request('/private', z.unknown())).toMatchObject({ ok: true });
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) {
    expect(await client.request('/private', z.unknown(), { method })).toMatchObject({ ok: false });
  }
  expect(fetcher).toHaveBeenCalledOnce();
  mounted = false;
  expect(await client.request('/private', z.unknown())).toMatchObject({ ok: false });
  expect(fetcher).toHaveBeenCalledOnce();
  runtime.queryClient.clear();
});

it('gates existing push token rotations through the runtime and resumes with the latest token exactly once', async () => {
  const fetcher = vi.fn<typeof fetch>(async (_url, init) =>
    init?.method === 'PUT'
      ? Response.json({ id: 'device', deviceId: 'stable-id', active: true })
      : new Response(null, { status: 204 }),
  );
  const runtime = createAppRuntime(config, { fetcher });
  runtime.sessionStore.getState().establish(tokens);
  let rotate: ((token: string) => void) | undefined;
  const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
    createMedia: media,
    streamFetch: offlineStream,
    push: {
      tokens: {
        getToken: async () => 'initial-native-token-value',
        subscribe: (listener) => {
          rotate = listener;
          return () => {
            rotate = undefined;
          };
        },
      },
      storage: { get: async () => 'stable-id', set: async () => {}, remove: async () => {} },
      createDeviceId: () => 'stable-id',
    },
  });
  let writesEnabled = true;
  const registration = communication.push('hotel', () => writesEnabled);
  try {
    await registration.register();
    writesEnabled = false;
    rotate?.('pending-recheck-native-token');
    await Promise.resolve();
    rotate?.('failed-recheck-native-token');
    await Promise.resolve();
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(1);
    writesEnabled = true;
    await registration.register();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ token: 'failed-recheck-native-token' }));
    writesEnabled = false;
    await registration.revoke();
    expect(fetcher.mock.calls.at(-1)?.[1]?.method).toBe('POST');
  } finally {
    await registration.revoke();
    runtime.queryClient.clear();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  }
});

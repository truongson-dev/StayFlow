import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { VoiceMediaError, VoiceTeardownError, type VoiceMediaPort } from '@repo/shared/platform';
import { createVoiceParticipation, type VoiceParticipationDependencies } from './voice-participation';
const session = {
  id: 's',
  channelId: 'ch',
  staffId: 'staff',
  joinedAt: '2026-01-01T00:00:00Z',
  leftAt: null,
  lastSeenAt: '2026-01-01T00:00:00Z',
};
function fixture(
  waitForCredentials?: (signal: AbortSignal) => Promise<void>,
  now?: () => number,
  joinResponse: Record<string, unknown> = {},
  onChanged?: () => void | Promise<void>,
  admission: Partial<Pick<VoiceParticipationDependencies, 'beforeJoin' | 'onInterrupted'>> = {},
) {
  const calls: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    calls.push(url);
    const currentSession = { ...session, lastSeenAt: new Date(Date.now()).toISOString() };
    return Response.json(
      url.endsWith('/sessions')
        ? {
            session: currentSession,
            serverUrl: 'wss://voice.example',
            roomName: 'room',
            participantIdentity: 'staff',
            accessToken: 'secret',
            tokenExpiresAt: new Date(Date.now() + 120_000).toISOString(),
            heartbeatIntervalSeconds: 20,
            leaseSeconds: 60,
            ...joinResponse,
          }
        : currentSession,
    );
  });
  const media: VoiceMediaPort = {
    connect: vi.fn(async () => undefined),
    setTransmitting: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
  };
  const onError = vi.fn();
  const voice = createVoiceParticipation({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    accommodationId: 'a',
    channelId: 'ch',
    media,
    onError,
    onChanged,
    waitForCredentials,
    now,
    ...admission,
  });
  return { voice, media, calls, fetcher, onError };
}
afterEach(() => vi.useRealTimers());
describe('voice participation lifecycle', () => {
  it('connects muted, transmits only on command, heartbeats from lease, leaves', async () => {
    vi.useFakeTimers();
    const { voice, media, calls } = fixture();
    await voice.join();
    expect(voice.store.getState()).toEqual({ phase: 'connected', transmitting: false, ended: false });
    expect(media.connect).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'wss://voice.example', token: 'secret' }),
    );
    await voice.setTransmitting(true);
    expect(voice.store.getState().transmitting).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls.some((url) => url.endsWith('/heartbeat'))).toBe(true);
    await voice.leave('user');
    expect(media.disconnect).toHaveBeenCalled();
    expect(calls.at(-1)).toMatch(/\/s\/leave$/);
    const count = calls.length;
    await vi.advanceTimersByTimeAsync(200_000);
    expect(calls).toHaveLength(count);
    expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
  });
  it('mutes after release even when microphone enable is still pending', async () => {
    const { voice, media } = fixture();
    await voice.join();
    let finishEnabling: (() => void) | undefined;
    vi.mocked(media.setTransmitting).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishEnabling = resolve;
        }),
    );
    const pressing = voice.setTransmitting(true);
    await vi.waitFor(() => expect(finishEnabling).toBeDefined());
    const releasing = voice.setTransmitting(false);
    finishEnabling?.();
    await Promise.all([pressing, releasing]);
    expect(media.setTransmitting).toHaveBeenNthCalledWith(2, true);
    expect(media.setTransmitting).toHaveBeenNthCalledWith(3, false);
    expect(voice.store.getState()).toEqual({ phase: 'connected', transmitting: false, ended: false });
    await voice.leave();
  });
  it('compensates failed media connect and never retains provider credentials', async () => {
    const { voice, media, calls } = fixture();
    vi.mocked(media.connect).mockRejectedValue(new Error('mic denied'));
    await expect(voice.join()).rejects.toThrow('mic denied');
    expect(calls.at(-1)).toMatch(/\/leave\?reason=CLIENT_ERROR$/);
    expect(JSON.stringify(voice.store.getState())).not.toContain('secret');
  });
  it.each(['MICROPHONE_DENIED', 'BACKGROUND_ACCESS_DENIED', 'APP_INACTIVE', 'SERVICE_UNAVAILABLE'] as const)(
    'tells the backend that a join stopped at %s when the platform names the step',
    async (failure) => {
      const { voice, media, calls } = fixture();
      vi.mocked(media.connect).mockRejectedValue(new VoiceMediaError(failure, 'step failed'));
      await expect(voice.join()).rejects.toThrow('step failed');
      expect(calls.at(-1)).toMatch(new RegExp(`/s/leave\\?reason=${failure}$`));
    },
  );
  it('tells the backend a media connect that outlived its budget timed out', async () => {
    vi.useFakeTimers();
    const { voice, media, calls } = fixture();
    vi.mocked(media.connect).mockImplementation(async () => new Promise<void>(() => undefined));
    const joining = expect(voice.join()).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(15_000);
    await joining;
    expect(calls.at(-1)).toMatch(/\/s\/leave\?reason=CONNECT_TIMEOUT$/);
  });
  it('rejects a media connect that outlived its budget with the typed step, not a raw AbortError', async () => {
    vi.useFakeTimers();
    const { voice, media } = fixture();
    vi.mocked(media.connect).mockImplementation(async () => new Promise<void>(() => undefined));
    const joining = voice.join().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(15_000);
    const error = await joining;
    expect(error).toBeInstanceOf(VoiceMediaError);
    expect(error).toMatchObject({ name: 'VoiceMediaError', failure: 'CONNECT_TIMEOUT' });
    expect((error as Error).cause).toMatchObject({ name: 'AbortError' });
    expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
  });
  describe('a step other than the media connect that outlives its budget', () => {
    const hang = () => new Promise<never>(() => undefined);
    const steps: Array<[string, (f: ReturnType<typeof fixture>) => void]> = [
      [
        'the join request',
        ({ fetcher }) => {
          const answer = fetcher.getMockImplementation()!;
          fetcher.mockImplementation((input, init) =>
            String(input).endsWith('/sessions') ? hang() : answer(input, init),
          );
        },
      ],
      [
        'the muting after the connect',
        ({ media }) => void vi.mocked(media.setTransmitting).mockImplementationOnce(hang),
      ],
      ['the native heartbeat start', ({ media }) => void Object.assign(media, { startHeartbeat: vi.fn(hang) })],
    ];
    it.each(steps)('fails the join at %s with the typed step the app words as a connect failure', async (_, hold) => {
      vi.useFakeTimers();
      const context = fixture();
      hold(context);
      const joining = context.voice.join().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(3_000);
      const error = await joining;
      expect(error).toBeInstanceOf(VoiceMediaError);
      expect(error).toMatchObject({ failure: 'CONNECT_TIMEOUT' });
      expect(context.voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
    });
    it('tells the backend a step after the session was created timed out', async () => {
      vi.useFakeTimers();
      const { voice, media, calls } = fixture();
      vi.mocked(media.setTransmitting).mockImplementationOnce(hang);
      const joining = voice.join().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(3_000);
      await joining;
      expect(calls.at(-1)).toMatch(/\/s\/leave\?reason=CONNECT_TIMEOUT$/);
    });
    it('ends a join cancelled during such a step quietly: no error, no timeout reported to the backend', async () => {
      vi.useFakeTimers();
      const { voice, media, calls, onError } = fixture();
      vi.mocked(media.setTransmitting).mockImplementationOnce(hang);
      const joining = voice.join();
      await vi.waitFor(() => expect(media.setTransmitting).toHaveBeenCalled());
      await voice.leave();
      await vi.advanceTimersByTimeAsync(5_000);
      await expect(joining).resolves.toBeUndefined();
      expect(calls.some((url) => url.includes('CONNECT_TIMEOUT'))).toBe(false);
      expect(onError).not.toHaveBeenCalled();
    });
  });
  it('ends a join the user cancelled during the connect quietly, with no timeout reported', async () => {
    vi.useFakeTimers();
    const { voice, media, calls } = fixture();
    vi.mocked(media.connect).mockImplementation(async () => new Promise<void>(() => undefined));
    const joining = voice.join();
    await vi.waitFor(() => expect(media.connect).toHaveBeenCalled());
    await voice.leave();
    await expect(joining).resolves.toBeUndefined();
    expect(calls.some((url) => url.includes('CONNECT_TIMEOUT'))).toBe(false);
  });
  it('tells the backend a lease that was unusable on arrival and never connects', async () => {
    const { voice, media, calls } = fixture(undefined, undefined, { heartbeatIntervalSeconds: 60 });
    await expect(voice.join()).rejects.toThrow('Invalid voice lease');
    expect(media.connect).not.toHaveBeenCalled();
    expect(calls.at(-1)).toMatch(/\/s\/leave\?reason=LEASE_INVALID$/);
  });
  it('sends no reason when the join request itself fails because no session exists to end', async () => {
    const { voice, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(Response.json({ code: 'COMMUNICATION_VOICE_UNAVAILABLE' }, { status: 503 }));
    await expect(voice.join()).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(voice.store.getState().phase).toBe('idle');
  });
  it('leave during a late connect waits compensation and never restores connected state', async () => {
    const { voice, media } = fixture();
    let connected: (() => void) | undefined;
    vi.mocked(media.connect).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          connected = resolve;
        }),
    );
    const joining = voice.join();
    await vi.waitFor(() => expect(connected).toBeDefined());
    const leaving = voice.leave();
    connected?.();
    await Promise.all([joining, leaving]);
    expect(voice.store.getState().phase).toBe('idle');
    expect(media.disconnect).toHaveBeenCalled();
  });
  it('leave interrupts a never-resolving connect and disconnects immediately', async () => {
    const { voice, media, calls } = fixture();
    vi.mocked(media.connect).mockImplementation(async () => new Promise<void>(() => undefined));
    const joining = voice.join();
    await vi.waitFor(() => expect(media.connect).toHaveBeenCalled());
    await voice.leave();
    await joining;
    expect(media.disconnect).toHaveBeenCalled();
    expect(calls.at(-1)).toMatch(/\/leave$/);
    expect(voice.store.getState().phase).toBe('idle');
  });
  it('leave interrupts a never-resolving heartbeat and does not wait for network', async () => {
    vi.useFakeTimers();
    const { voice, media, fetcher } = fixture();
    await voice.join();
    fetcher.mockImplementationOnce(async () => new Promise<Response>(() => undefined));
    await vi.advanceTimersByTimeAsync(20_000);
    await voice.leave();
    expect(media.disconnect).toHaveBeenCalled();
    expect(voice.store.getState().phase).toBe('idle');
  });
  it('defers an unsent heartbeat through credential rotation without transport timeout or replay', async () => {
    vi.useFakeTimers();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { voice, calls, onError } = fixture(() => gate);
    await voice.join();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(calls.some((url) => url.endsWith('/heartbeat'))).toBe(false);
    expect(onError).not.toHaveBeenCalled();
    expect(voice.store.getState().phase).toBe('connected');
    release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.filter((url) => url.endsWith('/heartbeat'))).toHaveLength(1);
    await voice.leave();
  });
  it('does not hold voice beyond its lease when credential rotation never settles', async () => {
    vi.useFakeTimers();
    const { voice, onError } = fixture(() => new Promise<void>(() => undefined));
    await voice.join();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(voice.store.getState().phase).toBe('idle');
    expect(onError).toHaveBeenCalled();
  });
  it('heartbeat failure stops media and reports background failure', async () => {
    vi.useFakeTimers();
    const { voice, fetcher, media, onError } = fixture();
    await voice.join();
    fetcher.mockResolvedValueOnce(new Response('', { status: 403 }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onError).toHaveBeenCalled();
    expect(media.disconnect).toHaveBeenCalled();
    expect(voice.store.getState().phase).toBe('idle');
  });
  it('keeps a healthy connection beyond media token expiry until explicit leave', async () => {
    vi.useFakeTimers();
    const { voice, media, onError, calls } = fixture();
    await voice.join();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(onError).not.toHaveBeenCalled();
    expect(voice.store.getState()).toEqual({ phase: 'connected', transmitting: false, ended: false });
    expect(media.disconnect).not.toHaveBeenCalled();
    expect(media.connect).toHaveBeenCalledTimes(1);
    expect(calls.filter((url) => url.endsWith('/heartbeat'))).toHaveLength(31);
    expect(calls.filter((url) => url.endsWith('/sessions'))).toHaveLength(1);
    expect(calls.some((url) => url.endsWith('/leave'))).toBe(false);
    await voice.leave('user');
    expect(media.disconnect).toHaveBeenCalled();
    expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
    expect(calls.at(-1)).toMatch(/\/s\/leave$/);
    const count = calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toHaveLength(count);
  });
  it('a leave the server did not hear about still succeeds: it is reported and the next leave can revoke', async () => {
    const { voice, fetcher, media, calls, onError } = fixture();
    await voice.join();
    fetcher.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(voice.leave('user')).resolves.toBeUndefined();
    expect(media.disconnect).toHaveBeenCalled();
    expect(voice.store.getState().phase).toBe('idle');
    expect(onError).toHaveBeenCalledOnce();
    await voice.leave('user');
    expect(calls.at(-1)).toMatch(/\/leave$/);
  });
});

it('uses native heartbeat exclusively and compensates terminal native failure', async () => {
  vi.useFakeTimers();
  const { voice, media, calls, onError } = fixture();
  let onFailure: ((error: unknown) => void) | undefined;
  media.startHeartbeat = vi.fn(async (input) => {
    onFailure = input.onFailure;
  });
  await voice.join();
  expect(media.startHeartbeat).toHaveBeenCalledWith(
    expect.objectContaining({ sessionId: 's', intervalMs: 20_000, leaseMs: 60_000 }),
  );
  await vi.advanceTimersByTimeAsync(120_000);
  expect(calls.some((url) => url.endsWith('/heartbeat'))).toBe(false);
  expect(voice.store.getState().phase).toBe('connected');
  onFailure?.(new Error('Native heartbeat failed'));
  await vi.advanceTimersByTimeAsync(0);
  expect(onError).toHaveBeenCalled();
  expect(media.disconnect).toHaveBeenCalled();
  expect(calls.at(-1)).toMatch(/\/s\/leave$/);
  expect(voice.store.getState().phase).toBe('idle');
});

it('uses elapsed deadlines with skewed server timestamps and accounts for join latency', async () => {
  let elapsed = 100;
  const media: VoiceMediaPort = {
    connect: vi.fn(async () => undefined),
    setTransmitting: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
    startHeartbeat: vi.fn(async () => undefined),
  };
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) => {
      if (String(url).endsWith('/sessions')) {
        elapsed += 5000;
        return Response.json({
          session: { ...session, lastSeenAt: '2000-01-01T00:00:00Z' },
          serverUrl: 'wss://voice.test',
          roomName: 'room',
          participantIdentity: 'staff',
          accessToken: 'media',
          tokenExpiresAt: '2000-01-01T00:02:00Z',
          heartbeatIntervalSeconds: 20,
          leaseSeconds: 60,
        });
      }
      return Response.json(session);
    },
  });
  const voice = createVoiceParticipation({ client, media, accommodationId: 'a', channelId: 'ch', now: () => elapsed });
  await voice.join();
  expect(voice.store.getState().phase).toBe('connected');
  expect(media.startHeartbeat).toHaveBeenCalledWith(expect.objectContaining({ leaseDeadlineMs: 60_100 }));
  expect(60_100 - elapsed).toBe(55_000);
  await voice.leave();
});

function retryFixture(heartbeat: () => Promise<Response>, waitForCredentials?: (signal: AbortSignal) => Promise<void>) {
  const context = fixture(waitForCredentials);
  const original = context.fetcher.getMockImplementation()!;
  context.fetcher.mockImplementation((input, init) =>
    String(input).endsWith('/heartbeat') ? heartbeat() : original(input, init),
  );
  return context;
}
const heartbeatResponse = () => Response.json({ ...session, lastSeenAt: new Date().toISOString() });

it('retries transient failures with bounded backoff then returns to the normal heartbeat interval', async () => {
  vi.useFakeTimers();
  const heartbeat = vi
    .fn<() => Promise<Response>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ message: 'temporary' }, { status: 503 }))
    .mockImplementation(async () => heartbeatResponse());
  const { voice, onError } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(0);
  expect(heartbeat).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(999);
  expect(heartbeat).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(heartbeat).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1999);
  expect(heartbeat).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(heartbeat).toHaveBeenCalledTimes(3);
  expect(voice.store.getState().phase).toBe('connected');
  expect(onError).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(heartbeat).toHaveBeenCalledTimes(4);
  await voice.leave();
});

it('expires the original lease under continuous failures and sends no requests after teardown', async () => {
  vi.useFakeTimers();
  const heartbeat = vi.fn(async () => {
    throw new Error('offline');
  });
  const { voice, media, onError } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(voice.store.getState().phase).toBe('idle');
  expect(media.disconnect).toHaveBeenCalled();
  expect(onError).toHaveBeenCalled();
  const attempts = heartbeat.mock.calls.length;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(heartbeat).toHaveBeenCalledTimes(attempts);
});

it('honors a Retry-After beyond the lease without spinning or extending the session', async () => {
  vi.useFakeTimers();
  const heartbeat = vi.fn(async () =>
    Response.json({ message: 'later' }, { status: 429, headers: { 'Retry-After': '120' } }),
  );
  const { voice } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(59_999);
  expect(heartbeat).toHaveBeenCalledOnce();
  expect(voice.store.getState().phase).toBe('connected');
  await vi.advanceTimersByTimeAsync(1);
  expect(heartbeat).toHaveBeenCalledOnce();
  expect(voice.store.getState().phase).toBe('idle');
});

it.each([400, 401, 403, 404, 409])('does not retry terminal heartbeat HTTP %i', async (status) => {
  vi.useFakeTimers();
  const heartbeat = vi.fn(async () => Response.json({ message: 'terminal' }, { status }));
  const { voice } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(heartbeat).toHaveBeenCalledOnce();
  expect(voice.store.getState().phase).toBe('idle');
});

it('does not accept a valid response for another session', async () => {
  vi.useFakeTimers();
  const heartbeat = vi.fn(async () => Response.json({ ...session, id: 'other' }));
  const { voice } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(0);
  expect(heartbeat).toHaveBeenCalledOnce();
  expect(voice.store.getState().phase).toBe('idle');
});

it('retries its own HTTP timeout but ignores a response delivered after leave', async () => {
  vi.useFakeTimers();
  let finish!: (value: Response) => void;
  const heartbeat = vi
    .fn<() => Promise<Response>>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockImplementation(async () => heartbeatResponse());
  const { voice } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(4000);
  expect(heartbeat).toHaveBeenCalledTimes(2);
  expect(voice.store.getState().phase).toBe('connected');
  await voice.leave();
  finish(heartbeatResponse());
  await vi.advanceTimersByTimeAsync(60_000);
  expect(voice.store.getState().phase).toBe('idle');
  expect(heartbeat).toHaveBeenCalledTimes(2);
});

it('recomputes the lease after credentials settle and cannot post after its deadline', async () => {
  vi.useFakeTimers();
  let resume!: () => void;
  const heartbeat = vi.fn(async () => heartbeatResponse());
  const { voice } = retryFixture(
    heartbeat,
    () =>
      new Promise((resolve) => {
        resume = resolve;
      }),
  );
  await voice.join();
  await vi.advanceTimersByTimeAsync(60_000);
  resume();
  await vi.advanceTimersByTimeAsync(0);
  expect(heartbeat).not.toHaveBeenCalled();
  expect(voice.store.getState().phase).toBe('idle');
});

it('caps a heartbeat timeout to the lease remaining after a slow credential wait', async () => {
  vi.useFakeTimers();
  let resume!: () => void;
  let finish!: (value: Response) => void;
  const heartbeat = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  const { voice } = retryFixture(
    heartbeat,
    () =>
      new Promise((resolve) => {
        resume = resolve;
      }),
  );
  await voice.join();
  await vi.advanceTimersByTimeAsync(59_000);
  resume();
  await vi.advanceTimersByTimeAsync(0);
  expect(heartbeat).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1000);
  expect(voice.store.getState().phase).toBe('idle');
  finish(heartbeatResponse());
  await vi.advanceTimersByTimeAsync(60_000);
  expect(voice.store.getState().phase).toBe('idle');
  expect(heartbeat).toHaveBeenCalledOnce();
});

it('waits for Retry-After even when ordinary exponential backoff would retry sooner', async () => {
  vi.useFakeTimers();
  const heartbeat = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({}, { status: 429, headers: { 'Retry-After': '3' } }))
    .mockImplementation(async () => heartbeatResponse());
  const { voice } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(2999);
  expect(heartbeat).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(heartbeat).toHaveBeenCalledTimes(2);
  expect(voice.store.getState().phase).toBe('connected');
  await voice.leave();
});

it('treats malformed success payloads as terminal rather than retrying them', async () => {
  vi.useFakeTimers();
  const heartbeat = vi.fn(async () => Response.json({ unexpected: true }));
  const { voice } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(voice.store.getState().phase).toBe('idle');
  expect(heartbeat).toHaveBeenCalledOnce();
});

it('tears down locally at lease expiry even while a media command holds the queue', async () => {
  vi.useFakeTimers();
  const heartbeat = vi.fn(async () => Response.json({}, { status: 429, headers: { 'Retry-After': '120' } }));
  const { voice, media } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(58_000);
  let finish!: () => void;
  vi.mocked(media.setTransmitting).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = voice.setTransmitting(true).catch(() => undefined);
  await vi.advanceTimersByTimeAsync(1999);
  expect(media.disconnect).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(media.disconnect).toHaveBeenCalled();
  finish();
  await pending;
  await vi.advanceTimersByTimeAsync(0);
  expect(voice.store.getState()).toEqual({
    phase: 'idle',
    transmitting: false,
    ended: true,
    endedEvent: expect.any(Object),
  });
  expect(heartbeat).toHaveBeenCalledOnce();
});

it('releases PTT immediately while heartbeat holds the command queue', async () => {
  vi.useFakeTimers();
  let finish!: (response: Response) => void;
  const heartbeat = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  const { voice, media } = retryFixture(heartbeat);
  await voice.join();
  await voice.setTransmitting(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(heartbeat).toHaveBeenCalledOnce();
  await voice.setTransmitting(false);
  expect(media.setTransmitting).toHaveBeenLastCalledWith(false);
  expect(voice.store.getState().transmitting).toBe(false);
  finish(heartbeatResponse());
  await vi.advanceTimersByTimeAsync(0);
  await voice.leave();
});

it('recovers muted without leaving or replaying a queued PTT press', async () => {
  vi.useFakeTimers();
  let finish!: (response: Response) => void;
  const heartbeat = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  const { voice, media, calls } = retryFixture(heartbeat);
  await voice.join();
  await vi.advanceTimersByTimeAsync(0);
  const press = voice.setTransmitting(true);
  voice.mediaReconnecting();
  expect(voice.store.getState()).toEqual({ phase: 'reconnecting', transmitting: false, ended: false });
  voice.mediaReconnected();
  finish(heartbeatResponse());
  await press;
  expect(voice.store.getState()).toEqual({ phase: 'connected', transmitting: false, ended: false });
  expect(vi.mocked(media.setTransmitting).mock.calls.every(([enabled]) => !enabled)).toBe(true);
  expect(calls.some((url) => url.endsWith('/leave'))).toBe(false);
  expect(media.disconnect).not.toHaveBeenCalled();
  await voice.setTransmitting(true);
  expect(voice.store.getState().transmitting).toBe(true);
  await voice.leave();
});

it('terminal media disconnect stops heartbeat and leaves the backend session exactly once', async () => {
  vi.useFakeTimers();
  const { voice, calls } = fixture();
  await voice.join();
  await vi.advanceTimersByTimeAsync(0);
  const leaving = voice.mediaDisconnected();
  const duplicate = voice.mediaDisconnected();
  await Promise.all([leaving, duplicate]);
  voice.mediaReconnected();
  const count = calls.length;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(calls).toHaveLength(count);
  expect(calls.filter((url) => url.endsWith('/leave'))).toHaveLength(1);
  expect(voice.store.getState()).toEqual({
    phase: 'idle',
    transmitting: false,
    ended: true,
    endedEvent: expect.any(Object),
  });
});

it('terminal media disconnect during join compensates the backend and ignores late SDK success', async () => {
  const { voice, media, calls } = fixture();
  let finish!: () => void;
  vi.mocked(media.connect).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const joining = voice.join();
  await vi.waitFor(() => expect(media.connect).toHaveBeenCalledOnce());
  await voice.mediaDisconnected();
  await joining;
  finish();
  await Promise.resolve();
  expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
  expect(calls.filter((url) => url.endsWith('/leave'))).toHaveLength(1);
});

it.each(['connect', 'mute', 'credentials'] as const)(
  'rejects a lease expiring during join %s without publishing connected',
  async (stage) => {
    vi.useFakeTimers();
    let elapsed = 0;
    const { voice, media } = fixture(
      async () => {
        if (stage === 'credentials') elapsed = 60_000;
      },
      () => elapsed,
    );
    media.startHeartbeat = vi.fn(async () => undefined);
    if (stage === 'connect')
      vi.mocked(media.connect).mockImplementation(async () => {
        elapsed = 60_000;
      });
    if (stage === 'mute')
      vi.mocked(media.setTransmitting).mockImplementation(async () => {
        elapsed = 60_000;
      });
    const phases: string[] = [];
    voice.store.subscribe((state) => phases.push(state.phase));
    await expect(voice.join()).rejects.toThrow('Voice session lease expired');
    expect(phases).not.toContain('connected');
    expect(media.startHeartbeat).not.toHaveBeenCalled();
    expect(media.disconnect).toHaveBeenCalled();
    expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
  },
);

it.each(['before', 'during'] as const)(
  'rejects fallback PTT when elapsed time crosses expiry %s enabling the microphone',
  async (stage) => {
    vi.useFakeTimers();
    let elapsed = 0;
    const { voice, media } = fixture(undefined, () => elapsed);
    await voice.join();
    vi.mocked(media.setTransmitting).mockClear();
    if (stage === 'before') elapsed = 60_000;
    else
      vi.mocked(media.setTransmitting).mockImplementation(async (enabled) => {
        if (enabled) elapsed = 60_000;
      });
    await expect(voice.setTransmitting(true)).rejects.toThrow('Voice session lease expired');
    if (stage === 'before') expect(media.setTransmitting).not.toHaveBeenCalledWith(true);
    expect(media.setTransmitting).toHaveBeenCalledWith(false);
    expect(media.disconnect).toHaveBeenCalled();
    expect(voice.store.getState().transmitting).toBe(false);
    await voice.leave();
  },
);

describe('who ended the session', () => {
  it('marks only a session that ended on its own', async () => {
    const { voice } = fixture();
    await voice.join();
    await voice.leave('user');
    expect(voice.store.getState().ended).toBe(false);
    await voice.join();
    await voice.leave();
    expect(voice.store.getState().ended).toBe(true);
  });

  it('keeps a leave the user asked for from reading as an ended session at any moment of it', async () => {
    const { voice } = fixture();
    await voice.join();
    const phases: [string, boolean][] = [];
    voice.store.subscribe((state) => phases.push([state.phase, state.ended]));
    await voice.leave('user');
    expect(phases.length).toBeGreaterThan(0);
    expect(phases.filter(([, ended]) => ended)).toEqual([]);
  });

  it.each([
    ['connected', () => undefined],
    ['reconnecting', (voice: ReturnType<typeof fixture>['voice']) => voice.mediaReconnecting()],
  ])('marks a connection that dropped while %s, from the moment it starts to leave', async (_phase, interrupt) => {
    const { voice } = fixture();
    await voice.join();
    interrupt(voice);
    const seen: [string, boolean][] = [];
    voice.store.subscribe((state) => seen.push([state.phase, state.ended]));
    await voice.mediaDisconnected();
    expect(seen[0]).toEqual(['leaving', true]);
    expect(seen.every(([, ended]) => ended)).toBe(true);
    expect(voice.store.getState()).toEqual({
      phase: 'idle',
      transmitting: false,
      ended: true,
      endedEvent: expect.any(Object),
    });
  });

  it('does not mark a session that was never up', async () => {
    const { voice, media } = fixture();
    vi.mocked(media.connect).mockRejectedValue(new Error('mic denied'));
    await expect(voice.join()).rejects.toThrow('mic denied');
    expect(voice.store.getState().ended).toBe(false);
  });

  it('clears the mark as soon as a join starts, and when the user then leaves', async () => {
    const { voice } = fixture();
    await voice.join();
    await voice.mediaDisconnected();
    expect(voice.store.getState().ended).toBe(true);
    await voice.leave('user');
    expect(voice.store.getState().ended).toBe(false);
    await voice.join();
    await voice.mediaDisconnected();
    const joining = voice.join();
    expect(voice.store.getState().ended).toBe(false);
    await joining;
    expect(voice.store.getState()).toEqual({ phase: 'connected', transmitting: false, ended: false });
  });

  it('keeps the mark when a second teardown follows the one that ended the session', async () => {
    const { voice } = fixture();
    await voice.join();
    const dropped = voice.mediaDisconnected();
    void voice.leave();
    await dropped;
    expect(voice.store.getState().ended).toBe(true);
  });
});

describe('the teardown of a leave', () => {
  it('runs each local step once and tells the server once', async () => {
    const { voice, media, calls } = fixture();
    await voice.join();
    vi.mocked(media.setTransmitting).mockClear();
    await voice.leave('user');
    expect(media.setTransmitting).toHaveBeenCalledExactlyOnceWith(false);
    expect(media.disconnect).toHaveBeenCalledOnce();
    expect(calls.filter((url) => url.endsWith('/leave'))).toHaveLength(1);
  });

  it('starts the local teardown at once, even while an earlier command holds the queue', async () => {
    const { voice, media } = fixture();
    await voice.join();
    vi.mocked(media.setTransmitting).mockImplementationOnce(() => new Promise<void>(() => undefined));
    const pressing = voice.setTransmitting(true).catch(() => undefined);
    await vi.waitFor(() => expect(media.setTransmitting).toHaveBeenLastCalledWith(true));
    vi.mocked(media.setTransmitting).mockClear();
    const leaving = voice.leave('user');
    expect(media.setTransmitting).toHaveBeenCalledExactlyOnceWith(false);
    await vi.waitFor(() => expect(media.disconnect).toHaveBeenCalledOnce());
    await Promise.all([leaving, pressing]);
    expect(media.setTransmitting).toHaveBeenCalledOnce();
    expect(media.disconnect).toHaveBeenCalledOnce();
  });

  it('runs each local step once when the leave ends a join that is still waiting', async () => {
    const { voice, media } = fixture();
    vi.mocked(media.connect).mockImplementation(() => new Promise<void>(() => undefined));
    void voice.join().catch(() => undefined);
    await vi.waitFor(() => expect(media.connect).toHaveBeenCalledOnce());
    vi.mocked(media.setTransmitting).mockClear();
    await voice.leave('user');
    expect(media.setTransmitting).toHaveBeenCalledExactlyOnceWith(false);
    expect(media.disconnect).toHaveBeenCalledOnce();
  });

  it.each([
    ['STOP_TRANSMITTING', 'setTransmitting'],
    ['MEDIA_DISCONNECT', 'disconnect'],
  ] as const)(
    'names %s when it is the local step that failed, after the others ran and the server heard',
    async (step, method) => {
      const { voice, media, calls, onError } = fixture();
      await voice.join();
      vi.mocked(media[method]).mockRejectedValueOnce(new Error('native failure'));
      const outcome: unknown = await voice.leave('user').catch((error: unknown) => error);
      expect(outcome).toBeInstanceOf(VoiceTeardownError);
      expect(outcome).toMatchObject({
        steps: [step],
        cause: { errors: [expect.objectContaining({ message: 'native failure' })] },
      });
      expect(media.disconnect).toHaveBeenCalledOnce();
      expect(calls.at(-1)).toMatch(/\/s\/leave$/);
      expect(voice.store.getState().phase).toBe('idle');
      expect(onError).not.toHaveBeenCalled();
    },
  );

  it('names every local step that failed', async () => {
    const { voice, media } = fixture();
    await voice.join();
    vi.mocked(media.setTransmitting).mockRejectedValueOnce(new Error('mute'));
    vi.mocked(media.disconnect).mockRejectedValueOnce(new Error('disconnect'));
    await expect(voice.leave('user')).rejects.toMatchObject({ steps: ['STOP_TRANSMITTING', 'MEDIA_DISCONNECT'] });
  });

  it.each([
    ['STOP_TRANSMITTING', 'setTransmitting'],
    ['MEDIA_DISCONNECT', 'disconnect'],
  ] as const)('gives a hung %s 3 seconds, and nothing else waits for it', async (step, method) => {
    vi.useFakeTimers();
    const { voice, media, calls } = fixture();
    await voice.join();
    vi.mocked(media[method]).mockImplementationOnce(() => new Promise<void>(() => undefined));
    let outcome: unknown = 'pending';
    void voice.leave('user').then(
      () => (outcome = 'left'),
      (error: unknown) => (outcome = error),
    );
    await vi.advanceTimersByTimeAsync(2999);
    expect(outcome).toBe('pending');
    expect(calls.some((url) => url.endsWith('/s/leave'))).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome).toBeInstanceOf(VoiceTeardownError);
    expect(outcome).toMatchObject({ steps: [step] });
    expect(voice.store.getState().phase).toBe('idle');
  });

  it('shows nothing for a server that did not hear about the leave: it is reported, and the leave succeeds', async () => {
    vi.useFakeTimers();
    const { voice, fetcher, onError } = fixture();
    await voice.join();
    fetcher.mockImplementationOnce(() => new Promise<Response>(() => undefined));
    const leaving = voice.leave('user');
    await vi.advanceTimersByTimeAsync(3000);
    await expect(leaving).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledOnce();
    expect(voice.store.getState().phase).toBe('idle');
  });

  it('reports a refresh that failed after the leave, and the leave still succeeds', async () => {
    const onChanged = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValue(new Error('refresh failed'));
    const { voice, onError } = fixture(undefined, undefined, {}, onChanged);
    await voice.join();
    await expect(voice.leave('user')).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'refresh failed' }));
  });

  it('tells a failed join by the step that stopped it, and only reports the teardown that failed behind it', async () => {
    const { voice, media, fetcher, onError } = fixture();
    const stopped = new VoiceMediaError('CONNECT_FAILED', 'room refused');
    vi.mocked(media.connect).mockRejectedValue(stopped);
    vi.mocked(media.disconnect).mockRejectedValue(new Error('disconnect failed'));
    const answer = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (input, init) =>
      String(input).includes('/leave') ? new Response('', { status: 503 }) : answer(input, init),
    );
    const outcome: unknown = await voice.join().catch((error: unknown) => error);
    expect(outcome).toBe(stopped);
    expect(onError).toHaveBeenCalledWith(expect.any(VoiceTeardownError));
  });
});

describe('the order of the local teardown', () => {
  const hang = () => new Promise<void>(() => undefined);

  it('releases the microphone first and disconnects only once that is settled', async () => {
    const { voice, media } = fixture();
    await voice.join();
    let released: () => void = () => undefined;
    vi.mocked(media.setTransmitting).mockImplementationOnce(() => new Promise<void>((resolve) => (released = resolve)));
    const leaving = voice.leave('user');
    await Promise.resolve();
    expect(media.setTransmitting).toHaveBeenLastCalledWith(false);
    expect(media.disconnect).not.toHaveBeenCalled();
    released();
    await leaving;
    expect(media.disconnect).toHaveBeenCalledOnce();
    expect(vi.mocked(media.setTransmitting).mock.invocationCallOrder.at(-1)).toBeLessThan(
      vi.mocked(media.disconnect).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('still disconnects after a release that failed, and names only the release', async () => {
    const { voice, media } = fixture();
    await voice.join();
    vi.mocked(media.setTransmitting).mockRejectedValueOnce(new Error('mute failed'));
    await expect(voice.leave('user')).rejects.toMatchObject({ steps: ['STOP_TRANSMITTING'] });
    expect(media.disconnect).toHaveBeenCalledOnce();
  });

  it('still disconnects after a release that never settled, 3 seconds later', async () => {
    vi.useFakeTimers();
    const { voice, media } = fixture();
    await voice.join();
    vi.mocked(media.setTransmitting).mockImplementationOnce(hang);
    let outcome: unknown = 'pending';
    void voice.leave('user').then(
      () => (outcome = 'left'),
      (error: unknown) => (outcome = error),
    );
    await vi.advanceTimersByTimeAsync(2999);
    expect(media.disconnect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(media.disconnect).toHaveBeenCalledOnce();
    expect(outcome).toMatchObject({ name: 'VoiceTeardownError', steps: ['STOP_TRANSMITTING'] });
  });

  it('gives each of the two steps its own 3 seconds', async () => {
    vi.useFakeTimers();
    const { voice, media } = fixture();
    await voice.join();
    vi.mocked(media.setTransmitting).mockImplementationOnce(hang);
    vi.mocked(media.disconnect).mockImplementationOnce(hang);
    let outcome: unknown = 'pending';
    void voice.leave('user').then(
      () => (outcome = 'left'),
      (error: unknown) => (outcome = error),
    );
    await vi.advanceTimersByTimeAsync(5999);
    expect(outcome).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome).toMatchObject({ steps: ['STOP_TRANSMITTING', 'MEDIA_DISCONNECT'] });
    expect(voice.store.getState().phase).toBe('idle');
  });

  it('raises and reports nothing when the connection ended on its own and every local step had nothing left to do', async () => {
    const { voice, media, onError } = fixture();
    await voice.join();
    await expect(voice.mediaDisconnected()).resolves.toBeUndefined();
    expect(media.setTransmitting).toHaveBeenLastCalledWith(false);
    expect(media.disconnect).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
  });

  it('tells the server at once, without waiting for the microphone', async () => {
    vi.useFakeTimers();
    const { voice, media, calls } = fixture();
    await voice.join();
    vi.mocked(media.setTransmitting).mockImplementationOnce(hang);
    void voice.leave('user').catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.some((url) => url.endsWith('/leave'))).toBe(true);
  });
});

it('retains the ended event through cleanup and creates a new identity only for a new ended session', async () => {
  const { voice } = fixture();
  await voice.join();
  const dropping = voice.mediaDisconnected();
  const event = voice.store.getState().endedEvent;
  expect(event).toBeDefined();
  await dropping;
  expect(voice.store.getState().endedEvent).toBe(event);
  await voice.leave();
  expect(voice.store.getState().endedEvent).toBe(event);
  await voice.join();
  expect(voice.store.getState().endedEvent).toBeUndefined();
  await voice.mediaDisconnected();
  expect(voice.store.getState().endedEvent).toBeDefined();
  expect(voice.store.getState().endedEvent).not.toBe(event);
  await voice.leave('user');
});

it('keeps the default interruption policy used by Extension: close and wait for a user join', async () => {
  const f = fixture();
  await f.voice.join();
  await f.voice.mediaDisconnected();
  expect(f.voice.store.getState()).toMatchObject({ phase: 'idle', ended: true });
  expect(f.calls.filter((url) => url.endsWith('/sessions'))).toHaveLength(1);
});
it('offers recovery to the owner only after the expired transport has closed', async () => {
  const onInterrupted = vi.fn();
  const f = fixture(undefined, undefined, {}, undefined, { onInterrupted });
  await f.voice.join();
  await f.voice.mediaDisconnected();
  expect(onInterrupted).toHaveBeenCalledOnce();
  expect(f.media.disconnect).toHaveBeenCalled();
  expect(f.voice.store.getState().phase).toBe('idle');
  await f.voice.leave();
  expect(onInterrupted).toHaveBeenCalledOnce();
});
it('shows reconnecting while new-session admission waits and does not join before it passes', async () => {
  let finish!: () => void;
  const beforeJoin = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const f = fixture(undefined, undefined, {}, undefined, { beforeJoin });
  const recovery = f.voice.reconnect();
  await vi.waitFor(() => expect(beforeJoin).toHaveBeenCalledOnce());
  expect(f.voice.store.getState().phase).toBe('reconnecting');
  expect(f.calls).toHaveLength(0);
  finish();
  await recovery;
  expect(f.voice.store.getState().phase).toBe('connected');
  await f.voice.leave();
});

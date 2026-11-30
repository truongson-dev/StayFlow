import { afterEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { VoiceTeardownError, type VoiceBackgroundEvent, type VoiceMediaPort } from '@repo/shared/platform';
import { createVoiceParticipation } from './voice-participation';

afterEach(() => vi.useRealTimers());
function fixture(waitForCredentials?: (signal: AbortSignal) => Promise<void>) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-08T10:00:00Z'));
  const calls: { path: string; method?: string }[] = [];
  let joins = 0;
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, method: init?.method });
    const session = {
      id: `s${joins}`,
      channelId: 'c',
      staffId: 'staff',
      joinedAt: new Date(Date.now()).toISOString(),
      lastSeenAt: new Date(Date.now()).toISOString(),
      leftAt: null,
    };
    if (path.endsWith('/sessions')) {
      ++joins;
      return Response.json({
        session: { ...session, id: `s${joins}` },
        serverUrl: 'wss://media.test',
        roomName: 'room',
        participantIdentity: 'staff',
        accessToken: `secret${joins}`,
        tokenExpiresAt: new Date(Date.now() + 120_000).toISOString(),
        leaseSeconds: 60,
        heartbeatIntervalSeconds: 20,
        backgroundPttSupported: true,
        backgroundPttExpiresAt: expiresAt,
      });
    }
    if (path.includes('/ptt/devices/'))
      return init?.method === 'DELETE'
        ? new Response(null, { status: 204 })
        : Response.json({ channelUuid: 'uuid', expiresAt });
    if (path.endsWith('/transmission')) return new Response(null, { status: 204 });
    return Response.json(session);
  });
  let event: ((value: VoiceBackgroundEvent) => void) | undefined;
  const background = {
    prepare: vi.fn(async () => ({ deviceId: 'ios-device', channelUuid: 'uuid', token: 'apple-token' })),
    setExpiry: vi.fn(async () => undefined),
    subscribe: vi.fn((listener: (value: VoiceBackgroundEvent) => void) => {
      event = listener;
      return vi.fn();
    }),
    parkMedia: vi.fn(async () => undefined),
    leave: vi.fn(async () => undefined),
  };
  const media: VoiceMediaPort = {
    background,
    connect: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
    setTransmitting: vi.fn(async () => undefined),
  };
  const onError = vi.fn();
  const voice = createVoiceParticipation({
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    accommodationId: 'a',
    channelId: 'c',
    media,
    onError,
    waitForCredentials,
    now: () => Date.now(),
  });
  return { voice, calls, fetcher, background, media, onError, emit: (value: VoiceBackgroundEvent) => event?.(value) };
}
async function settle() {
  for (let i = 0; i < 30; ++i) await Promise.resolve();
}
it('keeps only PTT membership while parked and obtains fresh RTC credentials on wake', async () => {
  const f = fixture();
  await f.voice.join();
  f.emit({ type: 'standby' });
  await settle();
  expect(f.voice.store.getState().phase).toBe('standby');
  expect(f.background.parkMedia).toHaveBeenCalledOnce();
  expect(f.background.leave).not.toHaveBeenCalled();
  const heartbeats = f.calls.filter((c) => c.path.endsWith('/heartbeat')).length;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(f.calls.filter((c) => c.path.endsWith('/heartbeat'))).toHaveLength(heartbeats);
  f.emit({ type: 'wake' });
  // Waking rejoins through several budgeted steps; wait for the state itself, not for a guessed number of microtask turns.
  await vi.waitFor(() => expect(f.voice.store.getState().phase).toBe('connected'));
  expect(f.media.connect).toHaveBeenLastCalledWith({ url: 'wss://media.test', token: 'secret2' });
  await f.voice.leave();
  expect(f.calls.some((c) => c.method === 'DELETE' && c.path.includes('/ptt/devices/'))).toBe(true);
});
it('ends a join whose background registration never answers instead of waiting for ever', async () => {
  const f = fixture();
  const answer = f.fetcher.getMockImplementation()!;
  f.fetcher.mockImplementation((input, init) =>
    init?.method === 'PUT' && String(input).includes('/ptt/devices/')
      ? new Promise<Response>(() => undefined)
      : answer(input, init),
  );
  let outcome: unknown = 'pending';
  void f.voice.join().then(
    () => (outcome = 'joined'),
    (error: unknown) => (outcome = error),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  expect(outcome).toMatchObject({ name: 'VoiceMediaError', failure: 'CONNECT_TIMEOUT' });
  expect(f.voice.store.getState().phase).toBe('idle');
  expect(String(f.fetcher.mock.calls.at(-1)?.[0])).toMatch(/\/leave\?reason=CONNECT_TIMEOUT$/);
});
it('ends a join whose native background expiry never answers instead of waiting for ever', async () => {
  const f = fixture();
  f.background.setExpiry.mockImplementationOnce(() => new Promise<undefined>(() => undefined));
  let outcome: unknown = 'pending';
  void f.voice.join().then(
    () => (outcome = 'joined'),
    (error: unknown) => (outcome = error),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  expect(outcome).toMatchObject({ name: 'VoiceMediaError', failure: 'CONNECT_TIMEOUT' });
  expect(f.voice.store.getState().phase).toBe('idle');
  expect(String(f.fetcher.mock.calls.at(-1)?.[0])).toMatch(/\/leave\?reason=CONNECT_TIMEOUT$/);
});
it('ignores late native wake after logout and clears native membership', async () => {
  const f = fixture();
  await f.voice.join();
  f.emit({ type: 'standby' });
  await settle();
  await f.voice.leave();
  const count = f.calls.length;
  f.emit({ type: 'wake' });
  await settle();
  expect(f.calls).toHaveLength(count);
  expect(f.voice.store.getState().phase).toBe('idle');
  expect(f.background.leave).toHaveBeenCalled();
});
it('expires background membership at the work-shift deadline without a polling loop', async () => {
  const f = fixture();
  await f.voice.join();
  f.emit({ type: 'standby' });
  await settle();
  await vi.advanceTimersByTimeAsync(3600_001);
  await settle();
  expect(f.voice.store.getState().phase).toBe('idle');
  expect(f.background.leave).toHaveBeenCalled();
});
it('notifies sleeping receivers before publishing microphone audio', async () => {
  const f = fixture();
  await f.voice.join();
  const start = vi.mocked(f.media.setTransmitting);
  start.mockClear();
  await f.voice.setTransmitting(true);
  expect(f.calls.some((c) => c.path.endsWith('/transmission'))).toBe(true);
  expect(start).toHaveBeenCalledWith(true);
  await f.voice.leave();
});

it('acknowledges a wake restored during native preparation only after RTC connects', async () => {
  const f = fixture();
  f.background.prepare.mockImplementationOnce(async () => {
    f.emit({ type: 'wake', wakeId: 'restored-wake' });
    return { deviceId: 'ios-device', channelUuid: 'uuid', token: 'apple-token' };
  });
  await f.voice.join();
  expect(f.voice.store.getState().phase).toBe('connected');
  expect(f.calls.filter((call) => call.path.endsWith('/ready'))).toHaveLength(1);
  await f.voice.leave();
});
it('does not reconnect or publish when logout interrupts native registration', async () => {
  const f = fixture();
  let complete!: (value: { deviceId: string; channelUuid: string; token: string }) => void;
  f.background.prepare.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const joining = f.voice.join();
  await settle();
  const leaving = f.voice.leave();
  await settle();
  complete({ deviceId: 'ios-device', channelUuid: 'uuid', token: 'apple-token' });
  await Promise.all([joining, leaving]);
  expect(f.voice.store.getState().phase).toBe('idle');
  expect(f.media.connect).not.toHaveBeenCalled();
  expect(f.calls.some((call) => call.method === 'PUT' && call.path.includes('/ptt/devices/'))).toBe(false);
});

const deviceRevocations = (f: ReturnType<typeof fixture>) =>
  f.calls.filter((c) => c.method === 'DELETE' && c.path.includes('/ptt/devices/'));
it('leaves the background service and revokes the device registration once each', async () => {
  const f = fixture();
  await f.voice.join();
  await f.voice.leave('user');
  expect(f.background.leave).toHaveBeenCalledOnce();
  expect(deviceRevocations(f)).toHaveLength(1);
  expect(f.voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
});
it('names the background service when it is the local step that did not leave', async () => {
  const f = fixture();
  await f.voice.join();
  f.background.leave.mockRejectedValueOnce(new Error('service refused'));
  const outcome: unknown = await f.voice.leave('user').catch((error: unknown) => error);
  expect(outcome).toBeInstanceOf(VoiceTeardownError);
  expect(outcome).toMatchObject({ steps: ['BACKGROUND_LEAVE'] });
  expect(f.media.disconnect).toHaveBeenCalledOnce();
  expect(deviceRevocations(f)).toHaveLength(1);
});
it('gives a background service that never leaves 5 seconds, and nothing else waits for it', async () => {
  const f = fixture();
  await f.voice.join();
  f.background.leave.mockImplementationOnce(() => new Promise<undefined>(() => undefined));
  let outcome: unknown = 'pending';
  void f.voice.leave('user').then(
    () => (outcome = 'left'),
    (error: unknown) => (outcome = error),
  );
  await vi.advanceTimersByTimeAsync(4999);
  expect(outcome).toBe('pending');
  expect(deviceRevocations(f)).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(outcome).toMatchObject({ name: 'VoiceTeardownError', steps: ['BACKGROUND_LEAVE'] });
});
it('shows nothing for a device registration the server did not revoke: it is reported', async () => {
  const f = fixture();
  const answer = f.fetcher.getMockImplementation()!;
  f.fetcher.mockImplementation(async (input, init) =>
    init?.method === 'DELETE' && String(input).includes('/ptt/devices/')
      ? new Response('', { status: 500 })
      : answer(input, init),
  );
  await f.voice.join();
  await expect(f.voice.leave('user')).resolves.toBeUndefined();
  expect(f.onError).toHaveBeenCalledOnce();
  expect(f.background.leave).toHaveBeenCalledOnce();
});

it('runs the background service beside the media teardown, not after it', async () => {
  const f = fixture();
  await f.voice.join();
  f.media.setTransmitting = vi.fn(() => new Promise<void>(() => undefined));
  void f.voice.leave('user').catch(() => undefined);
  expect(f.background.leave).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(6_000);
});

async function standby(f: ReturnType<typeof fixture>) {
  await f.voice.join();
  f.emit({ type: 'standby' });
  await settle();
  expect(f.voice.store.getState().phase).toBe('standby');
}
it('ends a wake whose join request never answers instead of staying in reconnecting for ever', async () => {
  const f = fixture();
  await standby(f);
  const answer = f.fetcher.getMockImplementation()!;
  f.fetcher.mockImplementation((input, init) =>
    String(input).endsWith('/sessions') ? new Promise<Response>(() => undefined) : answer(input, init),
  );
  f.emit({ type: 'wake' });
  await settle();
  expect(f.voice.store.getState().phase).toBe('reconnecting');
  await vi.advanceTimersByTimeAsync(2_999);
  expect(f.voice.store.getState().phase).toBe('reconnecting');
  await vi.advanceTimersByTimeAsync(1);
  await settle();
  expect(f.voice.store.getState()).toMatchObject({ phase: 'idle', ended: true });
  expect(f.onError).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'VoiceMediaError', failure: 'CONNECT_TIMEOUT' }),
  );
});
it('ends a wake whose credentials never arrive instead of staying parked for ever', async () => {
  const hold = vi.fn(() => new Promise<void>(() => undefined));
  const f = fixture(hold);
  await standby(f);
  f.emit({ type: 'wake' });
  await vi.advanceTimersByTimeAsync(3_000);
  await settle();
  expect(hold).toHaveBeenCalledOnce();
  expect(f.voice.store.getState().phase).toBe('idle');
  expect(f.onError).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'VoiceMediaError', failure: 'CONNECT_TIMEOUT' }),
  );
});
it('does not call a wake that the user cancelled by leaving a timeout', async () => {
  const f = fixture();
  await standby(f);
  const answer = f.fetcher.getMockImplementation()!;
  f.fetcher.mockImplementation((input, init) =>
    String(input).endsWith('/sessions') ? new Promise<Response>(() => undefined) : answer(input, init),
  );
  f.emit({ type: 'wake' });
  await settle();
  await f.voice.leave('user');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(f.onError).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'VoiceMediaError' }));
  expect(f.voice.store.getState()).toMatchObject({ phase: 'idle', ended: false });
});

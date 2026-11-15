vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
// The permissions remember a refusal "for good" in the device's secure storage.
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  audioLevel: 0,
  microphoneEnabled: false,
  rooms: [] as Array<Map<string, Set<() => void>>>,
  stateListeners: new Set<(state: string) => void>(),
  batteryAllowed: vi.fn(),
  heartbeatStart: vi.fn(),
  heartbeatStop: vi.fn(),
  heartbeatPause: vi.fn(),
  heartbeatResume: vi.fn(),
  heartbeatFailure: vi.fn(),
  credentialListener: undefined as undefined | ((event: { sessionKey: string }) => void),
  heartbeatListener: undefined as undefined | ((failure: { sessionKey: string; message: string }) => void),
  serviceStart: vi.fn(),
  serviceStop: vi.fn(),
  remove: vi.fn(),
  appState: 'active',
  stateListener: (state: string) => {
    for (const listener of native.stateListeners) listener(state);
  },
  leaveListener: undefined as undefined | ((event: { sessionKey: string }) => void),
  permission: vi.fn(),
  permissionRequest: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  microphone: vi.fn(),
}));
vi.mock('@livekit/react-native', () => ({
  registerGlobals: vi.fn(),
  AudioSession: { startAudioSession: native.start, stopAudioSession: native.stop },
}));
vi.mock('react-native', () => ({
  AppRegistry: { registerHeadlessTask: vi.fn() },
  Platform: { OS: 'android', Version: 35 },
  NativeModules: {
    VoiceListening: {
      isBatteryOptimizationIgnored: native.batteryAllowed,
      start: native.serviceStart,
      stop: native.serviceStop,
      startHeartbeat: native.heartbeatStart,
      stopHeartbeat: native.heartbeatStop,
      pauseHeartbeat: native.heartbeatPause,
      resumeHeartbeat: native.heartbeatResume,
      getHeartbeatFailure: native.heartbeatFailure,
    },
  },
  NativeEventEmitter: class {
    addListener(event: string, listener: typeof native.leaveListener) {
      if (event === 'voiceListeningHeartbeatFailed') native.heartbeatListener = listener;
      else if (event === 'voiceListeningCredentialCheck') native.credentialListener = listener;
      else if (event === 'voiceListeningLeave') native.leaveListener = listener;
      return { remove: native.remove };
    }
  },
  AppState: {
    get currentState() {
      return native.appState;
    },
    addEventListener(_event: string, listener: typeof native.stateListener) {
      native.stateListeners.add(listener);
      return {
        remove() {
          native.remove();
          native.stateListeners.delete(listener);
        },
      };
    },
  },
  PermissionsAndroid: {
    check: native.permission,
    request: native.permissionRequest,
    PERMISSIONS: { RECORD_AUDIO: 'audio', POST_NOTIFICATIONS: 'notifications' },
  },
}));
vi.mock('livekit-client', () => ({
  Track: { Source: { Microphone: 'microphone' } },
  RoomEvent: {
    Disconnected: 'disconnected',
    Reconnecting: 'reconnecting',
    SignalReconnecting: 'signalReconnecting',
    Reconnected: 'reconnected',
  },
  Room: class {
    events = new Map<string, Set<() => void>>();
    constructor() {
      native.rooms.push(this.events);
    }
    on(event: string, listener: () => void) {
      if (!this.events.has(event)) this.events.set(event, new Set());
      this.events.get(event)!.add(listener);
      return this;
    }
    off(event: string, listener: () => void) {
      this.events.get(event)?.delete(listener);
      return this;
    }
    connect = native.connect;
    disconnect = native.disconnect;
    localParticipant = {
      getTrackPublication: () => ({
        track: {
          sender: { getStats: async () => new Map([['mic', { type: 'media-source', audioLevel: native.audioLevel }]]) },
        },
      }),
      setMicrophoneEnabled: native.microphone,
      get audioLevel() {
        return native.audioLevel;
      },
      get isMicrophoneEnabled() {
        return native.microphoneEnabled;
      },
    };
  },
}));
import { VoiceMediaError } from '@repo/shared/platform';
import { createNativeVoiceMedia } from './index';

beforeEach(() => {
  vi.resetAllMocks();
  native.batteryAllowed.mockResolvedValue(true);
  native.appState = 'active';
  native.stateListeners.clear();
  native.rooms.length = 0;
  native.leaveListener = undefined;
  native.microphone.mockResolvedValue(undefined);
  native.permission.mockResolvedValue(true);
});

describe('native headless voice lifecycle', () => {
  it('joins muted, transmits explicitly, and releases native audio on disconnect', async () => {
    const media = createNativeVoiceMedia();
    await media.connect({ url: 'wss://voice.test', token: 'token' });
    expect(native.connect).toHaveBeenCalledWith('wss://voice.test', 'token');
    expect(native.microphone).toHaveBeenLastCalledWith(false);
    await media.setTransmitting(true);
    expect(native.microphone).toHaveBeenLastCalledWith(true);
    await Promise.all([media.setTransmitting(false), media.disconnect()]);
    expect(native.disconnect).toHaveBeenCalledOnce();
    expect(native.stop).toHaveBeenCalledOnce();
    await expect(media.setTransmitting(true)).rejects.toThrow('not connected');
    await expect(media.setTransmitting(false)).resolves.toBeUndefined();
  });

  it('does not connect after microphone denial', async () => {
    native.permission.mockResolvedValue(false);
    await expect(createNativeVoiceMedia().connect({ url: 'wss://voice.test', token: 'token' })).rejects.toThrow(
      'permission',
    );
    expect(native.start).not.toHaveBeenCalled();
    expect(native.connect).not.toHaveBeenCalled();
  });

  it('never prompts for a permission: those are asked for before the join starts', async () => {
    const media = createNativeVoiceMedia();
    await media.connect({ url: 'wss://voice.test', token: 'token' });
    expect(native.permission).toHaveBeenCalledWith('audio');
    expect(native.permissionRequest).not.toHaveBeenCalled();
    await media.disconnect();
  });

  it('cleans up after a failed connection and allows retry', async () => {
    native.connect.mockRejectedValueOnce(new Error('connection failed'));
    const media = createNativeVoiceMedia();
    await expect(media.connect({ url: 'wss://voice.test', token: 'token' })).rejects.toThrow('connection failed');
    expect(native.stop).toHaveBeenCalledOnce();
    await media.connect({ url: 'wss://voice.test', token: 'fresh' });
    await media.disconnect();
    expect(native.stop).toHaveBeenCalledTimes(2);
  });

  it('interrupts a pending connection immediately and compensates if it resolves late', async () => {
    let finish!: () => void;
    native.connect.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const media = createNativeVoiceMedia();
    const connection = media.connect({ url: 'wss://voice.test', token: 'token' });
    const rejected = expect(connection).rejects.toThrow('cancelled');
    await vi.waitFor(() => expect(native.connect).toHaveBeenCalledOnce());
    await media.disconnect();
    expect(native.disconnect).toHaveBeenCalledOnce();
    expect(native.stop).toHaveBeenCalledOnce();
    await rejected;
    finish();
    await vi.waitFor(() => expect(native.disconnect).toHaveBeenCalledTimes(2));
    expect(native.microphone).not.toHaveBeenCalled();
  });
});

it('stops audio even when SDK disconnect rejects', async () => {
  const media = createNativeVoiceMedia();
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  native.disconnect.mockRejectedValueOnce(new Error('disconnect failed'));
  await expect(media.disconnect()).rejects.toThrow('disconnect failed');
  expect(native.stop).toHaveBeenCalledOnce();
});

it('bounds cleanup when SDK disconnect never settles', async () => {
  vi.useFakeTimers();
  try {
    const media = createNativeVoiceMedia();
    await media.connect({ url: 'wss://voice.test', token: 'token' });
    native.disconnect.mockReturnValueOnce(new Promise<void>(() => undefined));
    const rejected = expect(media.disconnect()).rejects.toThrow('timed out');
    expect(native.stop).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5_000);
    await rejected;
  } finally {
    vi.useRealTimers();
  }
});

it('starts a named foreground service before audio and stops the same session on leave', async () => {
  const copy = {
    channel: 'Voice',
    description: 'd',
    title: 'Listening to Operations',
    text: 't',
    open: 'o',
    leave: 'l',
  };
  const notification = vi.fn(() => copy);
  const media = createNativeVoiceMedia({ channelName: 'Operations', notification });
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  const key = native.serviceStart.mock.calls[0]?.[0] as string;
  expect(notification).toHaveBeenCalledWith('Operations');
  expect(native.serviceStart).toHaveBeenCalledWith(key, copy);
  expect(native.serviceStart.mock.invocationCallOrder[0]).toBeLessThan(native.start.mock.invocationCallOrder[0]!);
  await media.disconnect();
  expect(native.serviceStop).toHaveBeenCalledWith(key);
  expect(native.remove).toHaveBeenCalledTimes(2);
});

it('reaches each native module once however many times a leave asks for the teardown', async () => {
  const media = createNativeVoiceMedia({ channelName: 'Operations' });
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  const key = native.serviceStart.mock.calls[0]?.[0] as string;
  native.microphone.mockClear();
  await Promise.all([
    media.setTransmitting(false),
    media.disconnect(),
    media.disconnect(),
    media.setTransmitting(false),
  ]);
  await media.disconnect();
  await media.setTransmitting(false);
  expect(native.disconnect).toHaveBeenCalledOnce();
  expect(native.stop).toHaveBeenCalledOnce();
  expect(native.serviceStop).toHaveBeenCalledExactlyOnceWith(key);
  expect(native.remove).toHaveBeenCalledTimes(2);
  expect(native.microphone.mock.calls.length).toBeLessThanOrEqual(1);
});

it('routes only the matching notification Leave to feature cleanup', async () => {
  const onLeaveRequested = vi.fn();
  const media = createNativeVoiceMedia({ onLeaveRequested });
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  native.leaveListener?.({ sessionKey: 'old-session' });
  expect(onLeaveRequested).not.toHaveBeenCalled();
  native.leaveListener?.({ sessionKey: native.serviceStart.mock.calls[0]?.[0] as string });
  expect(onLeaveRequested).toHaveBeenCalledOnce();
  await media.disconnect();
});

it('mutes on background, keeps receiving, and rejects background PTT', async () => {
  const onBackground = vi.fn();
  const media = createNativeVoiceMedia({ onBackground });
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  await media.setTransmitting(true);
  native.appState = 'background';
  native.stateListener?.('background');
  expect(native.microphone).toHaveBeenLastCalledWith(false);
  expect(onBackground).toHaveBeenCalledOnce();
  expect(native.disconnect).not.toHaveBeenCalled();
  expect(native.serviceStop).not.toHaveBeenCalled();
  await expect(media.setTransmitting(true)).rejects.toThrow('Open the app');
  await media.disconnect();
});

it('compensates a delayed microphone enable after backgrounding even if foreground resumes', async () => {
  const media = createNativeVoiceMedia();
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  let finish!: () => void;
  native.microphone.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const transmitting = expect(media.setTransmitting(true)).rejects.toThrow('interrupted');
  native.appState = 'background';
  native.stateListener?.('background');
  native.appState = 'active';
  native.stateListener?.('active');
  finish();
  await transmitting;
  expect(native.microphone).toHaveBeenLastCalledWith(false);
  await media.disconnect();
});

it('does not start a foreground service when app is already backgrounded', async () => {
  native.appState = 'background';
  await expect(createNativeVoiceMedia().connect({ url: 'wss://voice.test', token: 'token' })).rejects.toThrow(
    'Open the app',
  );
  expect(native.serviceStart).not.toHaveBeenCalled();
});

it('stops the service when native audio setup fails', async () => {
  native.start.mockRejectedValueOnce(new Error('audio failed'));
  await expect(createNativeVoiceMedia().connect({ url: 'wss://voice.test', token: 'token' })).rejects.toThrow(
    'audio failed',
  );
  expect(native.serviceStop).toHaveBeenCalledWith(native.serviceStart.mock.calls[0]?.[0]);
});

it('uses one native heartbeat, rotates its bearer, and ignores stale/duplicate failure events', async () => {
  let token = 'initial';
  const onFailure = vi.fn();
  const media = createNativeVoiceMedia({
    heartbeat: { sessionUrl: 'https://api.test/voice/sessions', getAccessToken: () => token },
  });
  await media.connect({ url: 'wss://voice.test', token: 'media' });
  await media.startHeartbeat!({
    sessionId: 's/id',
    intervalMs: 20_000,
    leaseMs: 60_000,
    leaseDeadlineMs: 60_000,
    onFailure,
  });
  const key = native.serviceStart.mock.calls[0]?.[0] as string;
  expect(native.heartbeatStart).toHaveBeenCalledWith(
    key,
    'https://api.test/voice/sessions/s%2Fid/heartbeat',
    'initial',
    's/id',
    20_000,
    60_000,
    60_000,
  );
  await media.pauseHeartbeat!();
  token = 'rotated';
  await media.resumeHeartbeat!();
  expect(native.heartbeatPause).toHaveBeenCalledWith(key);
  expect(native.heartbeatResume).toHaveBeenCalledWith(key, 'rotated');
  native.heartbeatListener?.({ sessionKey: 'stale', message: 'ignored' });
  expect(onFailure).not.toHaveBeenCalled();
  native.heartbeatListener?.({ sessionKey: key, message: 'closed' });
  native.heartbeatListener?.({ sessionKey: key, message: 'closed' });
  expect(onFailure).toHaveBeenCalledOnce();
  await media.disconnect();
  expect(native.heartbeatStop).toHaveBeenCalledWith(key);
});

it('reconciles a native heartbeat failure missed while JS was asleep when foreground resumes', async () => {
  const onFailure = vi.fn();
  const media = createNativeVoiceMedia({
    heartbeat: { sessionUrl: 'https://api.test/sessions', getAccessToken: () => 'access' },
  });
  await media.connect({ url: 'wss://voice.test', token: 'media' });
  await media.startHeartbeat!({
    sessionId: 's',
    intervalMs: 20_000,
    leaseMs: 60_000,
    leaseDeadlineMs: 60_000,
    onFailure,
  });
  native.heartbeatFailure.mockResolvedValue({
    sessionKey: native.serviceStart.mock.calls[0]?.[0],
    message: 'Heartbeat HTTP 401',
  });
  native.stateListener?.('active');
  await vi.waitFor(() => expect(onFailure).toHaveBeenCalledOnce());
  await media.disconnect();
});

it('native credential-check events invoke the existing credential owner only for the active session', async () => {
  const checkCredentials = vi.fn(async () => undefined);
  const media = createNativeVoiceMedia({
    heartbeat: { sessionUrl: 'https://api.test/sessions', getAccessToken: () => 'access', checkCredentials },
  });
  await media.connect({ url: 'wss://voice.test', token: 'media' });
  await media.startHeartbeat!({
    sessionId: 's',
    intervalMs: 20_000,
    leaseMs: 60_000,
    leaseDeadlineMs: 60_000,
    onFailure: vi.fn(),
  });
  const key = native.serviceStart.mock.calls[0]?.[0] as string;
  native.credentialListener?.({ sessionKey: 'stale' });
  expect(checkCredentials).not.toHaveBeenCalled();
  native.credentialListener?.({ sessionKey: key });
  expect(checkCredentials).toHaveBeenCalledOnce();
  await media.disconnect();
  native.credentialListener?.({ sessionKey: key });
  expect(checkCredentials).toHaveBeenCalledOnce();
});

it('holds heartbeat startup during a credential rotation begun while audio was joining', async () => {
  let token = 'old';
  const media = createNativeVoiceMedia({
    heartbeat: { sessionUrl: 'https://api.test/sessions', getAccessToken: () => token },
  });
  await media.connect({ url: 'wss://voice.test', token: 'media' });
  await media.pauseHeartbeat!();
  const starting = media.startHeartbeat!({
    sessionId: 's',
    intervalMs: 20_000,
    leaseMs: 60_000,
    leaseDeadlineMs: 60_000,
    onFailure: vi.fn(),
  });
  await Promise.resolve();
  expect(native.heartbeatStart).not.toHaveBeenCalled();
  token = 'fresh';
  await media.resumeHeartbeat!();
  await starting;
  expect(native.heartbeatStart.mock.calls[0]?.[2]).toBe('fresh');
  await media.disconnect();
});

it('requires actual background access before microphone permission, audio, or foreground service starts', async () => {
  native.batteryAllowed.mockResolvedValue(false);
  const media = createNativeVoiceMedia();
  await expect(media.connect({ url: 'wss://voice.test', token: 'media' })).rejects.toThrow('Allow background');
  expect(native.permission).not.toHaveBeenCalled();
  expect(native.serviceStart).not.toHaveBeenCalled();
  expect(native.start).not.toHaveBeenCalled();
  expect(native.connect).not.toHaveBeenCalled();
  media.backgroundAccess?.dispose();
});

describe('join failures name the step that failed', () => {
  async function joinFailure(options: Parameters<typeof createNativeVoiceMedia>[0] = {}) {
    try {
      await createNativeVoiceMedia(options).connect({ url: 'wss://voice.test', token: 'token' });
    } catch (error) {
      return error;
    }
    throw new Error('Expected the join to fail');
  }

  it('a denied microphone', async () => {
    native.permission.mockResolvedValue(false);
    const error = await joinFailure();
    expect(error).toBeInstanceOf(VoiceMediaError);
    expect(error).toMatchObject({ failure: 'MICROPHONE_DENIED', message: 'Microphone permission was denied' });
  });

  it('missing background access', async () => {
    native.batteryAllowed.mockResolvedValue(false);
    expect(await joinFailure()).toMatchObject({ failure: 'BACKGROUND_ACCESS_DENIED' });
  });

  it('an app that is not in the foreground', async () => {
    native.appState = 'background';
    expect(await joinFailure()).toMatchObject({ failure: 'APP_INACTIVE' });
  });

  it('a foreground service that cannot start', async () => {
    const cause = new Error('service refused');
    native.serviceStart.mockRejectedValueOnce(cause);
    const error = await joinFailure();
    expect(error).toMatchObject({ failure: 'SERVICE_UNAVAILABLE', message: 'service refused', cause });
    expect(native.start).not.toHaveBeenCalled();
  });

  it('an audio session that cannot start', async () => {
    native.start.mockRejectedValueOnce(new Error('audio failed'));
    expect(await joinFailure()).toMatchObject({ failure: 'AUDIO_SESSION_FAILED', message: 'audio failed' });
    expect(native.connect).not.toHaveBeenCalled();
  });

  it('a room that cannot connect', async () => {
    const cause = new Error('could not reach the voice server');
    native.connect.mockRejectedValueOnce(cause);
    expect(await joinFailure()).toMatchObject({ failure: 'CONNECT_FAILED', cause });
  });

  it('a room whose connect fails, though the SDK announces it as a disconnect first', async () => {
    // livekit-client ends a failed attempt with RoomEvent.Disconnected and only then rejects room.connect, so the
    // join must still fail with its step instead of being cancelled like a call that was hung up.
    native.connect.mockImplementationOnce(async () => {
      for (const listener of native.rooms.at(-1)!.get('disconnected') ?? []) (listener as (reason?: number) => void)(7);
      throw new Error('could not establish pc connection');
    });
    const onDisconnected = vi.fn();
    const error = await joinFailure({ onDisconnected });
    expect(error).toBeInstanceOf(VoiceMediaError);
    expect(error).toMatchObject({ failure: 'CONNECT_FAILED', cause: 7 });
    expect(onDisconnected).not.toHaveBeenCalled();
    expect(native.stop).toHaveBeenCalledOnce();
  });

  it('a room that connects but cannot start muted', async () => {
    native.microphone.mockRejectedValueOnce(new Error('microphone busy'));
    expect(await joinFailure()).toMatchObject({ failure: 'CONNECT_FAILED', message: 'microphone busy' });
  });
});

function emitRoom(event: string, room = native.rooms.at(-1)!) {
  for (const listener of [...(room.get(event) ?? [])]) listener();
}

it('cleans terminal SDK disconnect once and detaches handlers before intentional cleanup', async () => {
  const onDisconnected = vi.fn();
  const media = createNativeVoiceMedia({ onDisconnected });
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  const room = native.rooms.at(-1)!;
  const delayed = [...room.get('disconnected')!][0]!;
  native.disconnect.mockImplementation(() => {
    emitRoom('disconnected', room);
    return Promise.resolve();
  });
  emitRoom('disconnected', room);
  delayed();
  await vi.waitFor(() => expect(native.serviceStop).toHaveBeenCalledOnce());
  expect(onDisconnected).toHaveBeenCalledOnce();
  expect(native.disconnect).toHaveBeenCalledOnce();
  expect(native.heartbeatStop).toHaveBeenCalledOnce();
  expect(native.stop).toHaveBeenCalledOnce();
  await media.disconnect();
  expect(native.disconnect).toHaveBeenCalledOnce();
});

it('cleans terminal media without an application callback and ignores an old room after rejoin', async () => {
  const media = createNativeVoiceMedia();
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  const oldEnded = [...native.rooms.at(-1)!.get('disconnected')!][0]!;
  emitRoom('disconnected');
  await vi.waitFor(() => expect(native.stop).toHaveBeenCalledOnce());
  await media.connect({ url: 'wss://voice.test', token: 'fresh' });
  oldEnded();
  await media.setTransmitting(true);
  expect(native.disconnect).toHaveBeenCalledOnce();
  await media.disconnect();
});

it('fails a join on a terminal SDK event as a connect failure and never restores a late connection', async () => {
  let finish!: () => void;
  native.connect.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const onDisconnected = vi.fn();
  const media = createNativeVoiceMedia({ onDisconnected });
  const joining = expect(media.connect({ url: 'wss://voice.test', token: 'token' })).rejects.toMatchObject({
    failure: 'CONNECT_FAILED',
  });
  await vi.waitFor(() => expect(native.connect).toHaveBeenCalledOnce());
  emitRoom('disconnected');
  await joining;
  // The join reports its own failure; nothing was established for the app to leave.
  expect(onDisconnected).not.toHaveBeenCalled();
  finish();
  await vi.waitFor(() => expect(native.disconnect).toHaveBeenCalledTimes(2));
  expect(native.microphone).not.toHaveBeenCalled();
});

it.each(['reconnecting', 'signalReconnecting'])(
  'mutes on %s and recovery never resumes a pending microphone enable',
  async (event) => {
    const onReconnecting = vi.fn();
    const onReconnected = vi.fn();
    const onDisconnected = vi.fn();
    const media = createNativeVoiceMedia({ onReconnecting, onReconnected, onDisconnected });
    await media.connect({ url: 'wss://voice.test', token: 'token' });
    let finish!: () => void;
    native.microphone.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const enabling = expect(media.setTransmitting(true)).rejects.toThrow('interrupted');
    emitRoom(event);
    emitRoom(event);
    expect(native.microphone).toHaveBeenLastCalledWith(false);
    await expect(media.setTransmitting(true)).rejects.toThrow('reconnecting');
    emitRoom('reconnected');
    finish();
    await enabling;
    expect(native.microphone).toHaveBeenLastCalledWith(false);
    expect(onReconnecting).toHaveBeenCalledOnce();
    expect(onReconnected).toHaveBeenCalledOnce();
    expect(onDisconnected).not.toHaveBeenCalled();
    expect(native.disconnect).not.toHaveBeenCalled();
    await media.disconnect();
  },
);

it('cleans active audio when battery exemption is revoked on resume, without calling it a leave on purpose', async () => {
  const onLeaveRequested = vi.fn();
  const onBackgroundRevoked = vi.fn(() => {
    void media.disconnect();
  });
  const media = createNativeVoiceMedia({ onLeaveRequested, onBackgroundRevoked });
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  expect(native.stateListeners.size).toBe(2);
  native.batteryAllowed.mockResolvedValue(false);
  native.stateListener('active');
  await vi.waitFor(() => expect(native.disconnect).toHaveBeenCalledOnce());
  expect(onBackgroundRevoked).toHaveBeenCalledOnce();
  expect(onLeaveRequested).not.toHaveBeenCalled();
  expect(native.stop).toHaveBeenCalledOnce();
  expect(native.serviceStop).toHaveBeenCalledOnce();
  media.backgroundAccess?.dispose();
});

it('tells a battery check that could not be read apart from a leave on purpose too', async () => {
  const onLeaveRequested = vi.fn();
  const onBackgroundRevoked = vi.fn();
  const media = createNativeVoiceMedia({ onLeaveRequested, onBackgroundRevoked });
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  native.batteryAllowed.mockRejectedValue(new Error('settings unavailable'));
  native.stateListener('active');
  await vi.waitFor(() => expect(onBackgroundRevoked).toHaveBeenCalledOnce());
  expect(onLeaveRequested).not.toHaveBeenCalled();
  await media.disconnect();
  media.backgroundAccess?.dispose();
});

it('reports local microphone amplitude only while connected and unmuted', async () => {
  const media = createNativeVoiceMedia();
  native.audioLevel = 0.7;
  native.microphoneEnabled = true;
  expect(await media.getAudioLevel?.()).toBe(0);
  await media.connect({ url: 'wss://voice.test', token: 'token' });
  expect(await media.getAudioLevel?.()).toBe(0.7);
  native.microphoneEnabled = false;
  expect(await media.getAudioLevel?.()).toBe(0);
  native.microphoneEnabled = true;
  await media.disconnect();
  expect(await media.getAudioLevel?.()).toBe(0);
});

describe('switching the microphone off', () => {
  async function connected() {
    const media = createNativeVoiceMedia();
    await media.connect({ url: 'wss://voice.test', token: 'token' });
    native.microphone.mockClear();
    return media;
  }

  it('counts a mute that fails while its own connection is torn down as done, whatever the SDK says', async () => {
    const media = await connected();
    let failMute: (error: Error) => void = () => undefined;
    native.microphone.mockImplementationOnce(() => new Promise<never>((_, reject) => (failMute = reject)));
    const muting = media.setTransmitting(false);
    await vi.waitFor(() => expect(native.microphone).toHaveBeenCalledOnce());
    const disconnecting = media.disconnect();
    failMute(new Error('unrelated wording'));
    await expect(muting).resolves.toBeUndefined();
    await disconnecting;
  });

  it('leaves the SDK alone once the room has ended on its own', async () => {
    const media = await connected();
    emitRoom('disconnected');
    await vi.waitFor(() => expect(native.serviceStop).toHaveBeenCalledOnce());
    native.microphone.mockRejectedValue(new Error('room is gone'));
    await expect(media.setTransmitting(false)).resolves.toBeUndefined();
    expect(native.microphone).not.toHaveBeenCalled();
  });

  it('still fails when the mute fails on a connection that is alive', async () => {
    const media = await connected();
    native.microphone.mockRejectedValueOnce(new Error('microphone busy'));
    await expect(media.setTransmitting(false)).rejects.toThrow('microphone busy');
    await media.disconnect();
  });
});

import { beforeEach, expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({
  supported: true,
  state: { currentState: 'active' },
  listener: undefined as undefined | ((value: Record<string, unknown>) => void),
  stateListener: undefined as undefined | ((value: string) => void),
  prepare: vi.fn(),
  expiry: vi.fn(),
  leave: vi.fn(),
  begin: vi.fn(),
  end: vi.fn(),
  connected: vi.fn(),
  receiving: vi.fn(),
  background: vi.fn(),
  observing: vi.fn(),
  remove: vi.fn(),
  stateRemove: vi.fn(),
}));
vi.mock('react-native', () => ({
  AppState: {
    get currentState() {
      return sdk.state.currentState;
    },
    addEventListener: (_: string, listener: (value: string) => void) => {
      sdk.stateListener = listener;
      return { remove: sdk.stateRemove };
    },
  },
}));
vi.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    isPttSupported: () => sdk.supported,
    preparePtt: sdk.prepare,
    pttExpiry: sdk.expiry,
    leavePtt: sdk.leave,
    beginPtt: sdk.begin,
    endPtt: sdk.end,
    pttConnected: sdk.connected,
    endReceivingPtt: sdk.receiving,
    pttBackground: sdk.background,
    startPttObserving: sdk.observing,
    drainPttEvents: () => [],
    addListener: (_: string, listener: typeof sdk.listener) => {
      sdk.listener = listener;
      return { remove: sdk.remove };
    },
  }),
}));
import { createIOSVoiceBackground } from './ios-ptt';
beforeEach(() => {
  vi.resetAllMocks();
  sdk.supported = true;
  sdk.state.currentState = 'active';
  sdk.prepare.mockResolvedValue({ deviceId: 'device', channelUUID: 'uuid', token: 'token' });
  for (const fn of [sdk.expiry, sdk.leave, sdk.begin, sdk.end, sdk.connected, sdk.receiving, sdk.background])
    fn.mockResolvedValue(undefined);
});
function fixture() {
  const parkMedia = vi.fn(async () => undefined);
  const onError = vi.fn();
  const ios = createIOSVoiceBackground({
    accommodationId: 'a',
    channelId: 'c',
    channelName: 'Radio',
    parkMedia,
    onError,
  })!;
  return { ios, parkMedia, onError };
}
it('returns no background adapter on an unsupported OS', () => {
  sdk.supported = false;
  expect(fixture().ios).toBeUndefined();
});
it('closes a late native join after leave without restoring lifecycle listeners', async () => {
  const f = fixture();
  let complete!: (value: { deviceId: string; channelUUID: string; token: string }) => void;
  sdk.prepare.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const joining = f.ios.port.prepare('2026-10-08T12:00:00Z');
  const rejected = expect(joining).rejects.toThrow('cancelled');
  await f.ios.port.leave();
  complete({ deviceId: 'device', channelUUID: 'uuid', token: 'token' });
  await rejected;
  expect(f.ios.managed).toBe(false);
  expect(sdk.observing).not.toHaveBeenCalled();
});
it('carries the scoped channel and work-shift deadline to native, then filters unrelated events', async () => {
  const f = fixture();
  const listener = vi.fn();
  f.ios.port.subscribe(listener);
  const expiry = '2026-10-08T12:00:00Z';
  expect(await f.ios.port.prepare(expiry)).toEqual({ deviceId: 'device', channelUuid: 'uuid', token: 'token' });
  expect(sdk.prepare).toHaveBeenCalledExactlyOnceWith('a', 'c', 'Radio', expiry);
  sdk.listener?.({ type: 'audio-active', channelUUID: 'other' });
  expect(listener).not.toHaveBeenCalled();
  sdk.listener?.({ type: 'incoming', channelUUID: 'uuid', participantIdentity: 'speaker', wakeId: 'wake' });
  sdk.listener?.({ type: 'audio-active', channelUUID: 'uuid' });
  expect(listener).toHaveBeenCalledExactlyOnceWith({ type: 'wake', wakeId: 'wake' });
});
it('keeps lifecycle observation while RTC is parked and ignores late native events after leave', async () => {
  const f = fixture();
  const listener = vi.fn();
  f.ios.port.subscribe(listener);
  await f.ios.port.prepare('2026-10-08T12:00:00Z');
  sdk.state.currentState = 'background';
  sdk.stateListener?.('background');
  expect(listener).toHaveBeenCalledWith({ type: 'standby' });
  await f.ios.port.parkMedia();
  expect(f.parkMedia).toHaveBeenCalledOnce();
  sdk.state.currentState = 'active';
  sdk.stateListener?.('active');
  expect(listener).toHaveBeenCalledWith({ type: 'foreground' });
  await f.ios.port.leave();
  const count = listener.mock.calls.length;
  sdk.listener?.({ type: 'audio-active', channelUUID: 'uuid' });
  expect(listener).toHaveBeenCalledTimes(count);
  expect(sdk.remove).toHaveBeenCalledOnce();
  expect(sdk.stateRemove).toHaveBeenCalledOnce();
});
it('waits for actual remote publication, then releases receiving when all peers mute', async () => {
  const f = fixture();
  await f.ios.port.prepare('2026-10-08T12:00:00Z');
  sdk.listener?.({ type: 'incoming', channelUUID: 'uuid', participantIdentity: 'speaker' });
  sdk.listener?.({ type: 'audio-active', channelUUID: 'uuid' });
  f.ios.connected([]);
  expect(sdk.receiving).not.toHaveBeenCalled();
  f.ios.connected([{ identity: 'speaker', isMicrophoneEnabled: true }]);
  expect(sdk.connected).toHaveBeenCalledOnce();
  f.ios.remoteMuted('speaker', [{ identity: 'speaker', isMicrophoneEnabled: false }]);
  expect(sdk.receiving).toHaveBeenCalledOnce();
  await f.ios.port.leave();
});

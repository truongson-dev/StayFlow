import { describe, expect, it, vi } from 'vitest';
import { RoomEvent, Track, type RemoteTrack, type Room } from 'livekit-client';
import { createBrowserVoiceMedia } from './index';

function fixture(connect: () => Promise<void> = async () => undefined) {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const sdk = {
    connect: vi.fn(connect),
    disconnect: vi.fn(async () => undefined),
    startAudio: vi.fn(async () => undefined),
    localParticipant: { setMicrophoneEnabled: vi.fn<(enabled: boolean) => Promise<void>>(async () => undefined) },
    on: vi.fn((event: string, listener: (...args: unknown[]) => void) => listeners.set(event, listener)),
    removeAllListeners: vi.fn(() => listeners.clear()),
    canPlaybackAudio: true,
  };
  const onPlaybackError = vi.fn();
  const media = createBrowserVoiceMedia({
    createRoom: () => sdk as unknown as Room,
    onPlaybackError,
  });
  return { sdk, media, onPlaybackError, emit: (event: string, ...args: unknown[]) => listeners.get(event)?.(...args) };
}

describe('browser voice media', () => {
  it('joins muted, transmits only on command and releases devices on disconnect', async () => {
    const { media, sdk } = fixture();
    await media.connect({ url: 'wss://voice.example.test', token: 'credential' });
    expect(sdk.connect).toHaveBeenCalledWith('wss://voice.example.test', 'credential');
    expect(sdk.localParticipant.setMicrophoneEnabled.mock.calls).toEqual([[false]]);
    await media.setTransmitting(true);
    await media.setTransmitting(false);
    expect(sdk.localParticipant.setMicrophoneEnabled.mock.calls).toEqual([[false], [true], [false]]);
    await media.disconnect();
    expect(sdk.disconnect).toHaveBeenCalledWith(true);
    await expect(media.setTransmitting(true)).rejects.toThrow('not connected');
  });

  it('cleans a late connection when disconnect wins and never enables its microphone', async () => {
    let resolveConnect: (() => void) | undefined;
    const { media, sdk } = fixture(
      () =>
        new Promise<void>((resolve) => {
          resolveConnect = resolve;
        }),
    );
    const connected = media.connect({ url: 'wss://voice.example.test', token: 'credential' });
    await vi.waitFor(() => expect(resolveConnect).toBeDefined());
    const enabled = media.setTransmitting(true);
    const disconnected = media.disconnect();
    // SDK teardown is called before the unfinished connection resolves.
    expect(sdk.disconnect).toHaveBeenCalledWith(true);
    await disconnected;
    resolveConnect?.();
    await Promise.all([connected, enabled, disconnected]);
    expect(sdk.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalledWith(true);
    expect(sdk.disconnect).toHaveBeenCalledWith(true);
  });

  it('propagates connection errors and releases partially initialized SDK resources', async () => {
    const failure = new Error('connection failed');
    const { media, sdk } = fixture(async () => {
      throw failure;
    });
    await expect(media.connect({ url: 'wss://voice.example.test', token: 'credential' })).rejects.toBe(failure);
    expect(sdk.disconnect).toHaveBeenCalledWith(true);
  });

  it('allows a new session while old connect hangs and isolates its late cleanup', async () => {
    let finishOld: (() => void) | undefined;
    const old = fixture(
      () =>
        new Promise<void>((resolve) => {
          finishOld = resolve;
        }),
    ).sdk;
    const next = fixture().sdk;
    const createRoom = vi
      .fn<() => Room>()
      .mockReturnValueOnce(old as unknown as Room)
      .mockReturnValueOnce(next as unknown as Room);
    const media = createBrowserVoiceMedia({ createRoom, onPlaybackError: vi.fn() });
    const oldConnection = media.connect({ url: 'wss://voice.example.test', token: 'old' });
    await vi.waitFor(() => expect(finishOld).toBeDefined());
    await media.disconnect();
    await media.connect({ url: 'wss://voice.example.test', token: 'new' });
    finishOld?.();
    await oldConnection;
    expect(next.disconnect).not.toHaveBeenCalled();
    await media.setTransmitting(true);
    expect(next.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(old.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalledWith(true);
    await media.disconnect();
  });

  it('plays incoming audio, reports autoplay rejection, and detaches on unsubscribe', async () => {
    const { media, emit, sdk, onPlaybackError } = fixture();
    const failure = new Error('autoplay blocked');
    const element = {
      play: vi.fn(async () => {
        throw failure;
      }),
      pause: vi.fn(),
      remove: vi.fn(),
    };
    const track = { kind: Track.Kind.Audio, attach: vi.fn(() => element), detach: vi.fn() };
    await media.connect({ url: 'wss://voice.example.test', token: 'credential' });
    emit(RoomEvent.TrackSubscribed, track as unknown as RemoteTrack);
    await vi.waitFor(() => expect(onPlaybackError).toHaveBeenCalledWith(failure));
    const resumed = media.resumeAudio();
    expect(sdk.startAudio).toHaveBeenCalledOnce();
    await resumed;
    emit(RoomEvent.TrackUnsubscribed, track);
    expect(element.pause).toHaveBeenCalledOnce();
    expect(track.detach).toHaveBeenCalledWith(element);
    expect(element.remove).toHaveBeenCalledOnce();
    await media.disconnect();
  });
});

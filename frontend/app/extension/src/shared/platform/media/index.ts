import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';
import type { VoiceMediaPort } from '@repo/shared/platform';

export interface BrowserVoiceMedia extends VoiceMediaPort {
  /** Call directly from a user gesture when the browser blocks remote audio. */
  resumeAudio(): Promise<void>;
}

export interface BrowserVoiceMediaOptions {
  /** Event-time playback failures cannot reject an already resolved connect. */
  onPlaybackError(error: unknown): void;
  createRoom?: () => Room;
}

/** Headless adapter: attached audio elements never become product UI. */
export function createBrowserVoiceMedia(options: BrowserVoiceMediaOptions): BrowserVoiceMedia {
  let room: Room | undefined;
  let generation = 0;
  let pending: Promise<unknown> = Promise.resolve();
  const audio = new Map<RemoteTrack, HTMLMediaElement>();

  const serialize = (operation: () => Promise<void>): Promise<void> => {
    const result = pending.then(operation, operation);
    pending = result.catch(() => undefined);
    return result;
  };

  const detach = (track: RemoteTrack) => {
    const element = audio.get(track);
    if (!element) return;
    element.pause();
    track.detach(element);
    element.remove();
    audio.delete(track);
  };

  const cleanup = async (previous = room) => {
    if (room === previous) {
      room = undefined;
      for (const track of audio.keys()) detach(track);
    }
    if (previous) {
      previous.removeAllListeners();
      // stopTracks=true releases browser capture devices as well as the connection.
      await previous.disconnect(true);
    }
  };

  return {
    connect(input) {
      const expected = ++generation;
      return serialize(async () => {
        if (expected !== generation) return;
        await cleanup();
        if (expected !== generation) return;
        const current = options.createRoom?.() ?? new Room();
        room = current;
        current.on(RoomEvent.TrackSubscribed, (track) => {
          if (room !== current || expected !== generation || track.kind !== Track.Kind.Audio) return;
          const element = track.attach();
          audio.set(track, element);
          // LiveKit also attempts autoplay in attach; explicit play exposes rejection.
          void element.play().catch((error: unknown) => {
            if (room === current && audio.get(track) === element) options.onPlaybackError(error);
          });
        });
        current.on(RoomEvent.TrackUnsubscribed, detach);
        current.on(RoomEvent.AudioPlaybackStatusChanged, () => {
          if (room === current && !current.canPlaybackAudio) {
            options.onPlaybackError(new Error('Browser blocked voice playback; call resumeAudio from a user gesture.'));
          }
        });
        current.on(RoomEvent.Disconnected, () => {
          if (room !== current) return;
          for (const track of audio.keys()) detach(track);
        });
        try {
          await current.connect(input.url, input.token);
          if (expected !== generation) {
            await cleanup(current);
            return;
          }
          // Joining never requests or publishes a live microphone.
          await current.localParticipant.setMicrophoneEnabled(false);
          if (expected !== generation) await cleanup(current);
        } catch (error) {
          await cleanup(current);
          throw error;
        }
      });
    },
    setTransmitting(enabled) {
      const expected = generation;
      return serialize(async () => {
        if (expected !== generation) return;
        const current = room;
        if (!current) {
          if (enabled) throw new Error('Voice media is not connected.');
          return;
        }
        await current.localParticipant.setMicrophoneEnabled(enabled);
        if (expected !== generation && enabled) await cleanup(current);
      });
    },
    disconnect() {
      ++generation;
      // Teardown must interrupt even a hung SDK connect/microphone request.
      // A later completion disposes its captured Room, never the next session.
      const disconnected = cleanup();
      pending = disconnected.catch(() => undefined);
      return disconnected;
    },
    resumeAudio() {
      // Do not queue: browsers require startAudio in the gesture call stack.
      return room?.startAudio() ?? Promise.resolve();
    },
  };
}

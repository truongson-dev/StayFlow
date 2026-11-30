import { AudioSession, registerGlobals } from '@livekit/react-native';
import { Room, RoomEvent, Track, type DisconnectReason } from 'livekit-client';
import { AppState, NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { ApiRequestError } from '@repo/shared/api';
import { VoiceMediaError, type VoiceMediaFailure, type VoiceMediaPort } from '@repo/shared/platform';
import { createVoiceBackgroundAccess } from './background-access';
import { createAndroidVoicePermissions } from './permissions';
import { registerVoiceRuntimeTask } from './runtime-task';
import { createIOSVoiceBackground } from './ios-ptt';

let initialized = false;
let sessionSequence = 0;
type HeartbeatFailure = { sessionKey: string; message: string; status?: number; reason?: 'failure' | 'leave' };
/** Foreground-service copy in the in-app language; Android would otherwise follow the system language. */
export type VoiceNotificationCopy = {
  channel: string;
  description: string;
  title: string;
  text: string;
  open: string;
  leave: string;
};
type ListeningModule = {
  start(sessionKey: string, copy: Partial<VoiceNotificationCopy>): Promise<void>;
  stop(sessionKey: string): Promise<void>;
  startHeartbeat(
    sessionKey: string,
    url: string,
    accessToken: string,
    sessionId: string,
    intervalMs: number,
    leaseMs: number,
    leaseDeadlineMs: number,
  ): Promise<void>;
  stopHeartbeat(sessionKey: string): Promise<void>;
  pauseHeartbeat(sessionKey: string): Promise<void>;
  resumeHeartbeat(sessionKey: string, accessToken: string): Promise<void>;
  getHeartbeatFailure(sessionKey: string): Promise<HeartbeatFailure | null>;
  addListener(event: string): void;
  removeListeners(count: number): void;
};
const cleanupTimeoutMs = 5_000;

/** Native cleanup cannot make logout wait indefinitely for an SDK/network promise. */
async function bounded(operation: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Native voice cleanup timed out')), cleanupTimeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Names the join step that failed so the backend can record why the session ended. */
async function step<T>(failure: VoiceMediaFailure, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw new VoiceMediaError(failure, error instanceof Error ? error.message : 'Voice media step failed', {
      cause: error,
    });
  }
}

type Connection = {
  room?: Room;
  sessionKey: string;
  service?: ListeningModule;
  subscriptions: { remove(): void }[];
  transmitGeneration: number;
  heartbeatFailure?: (failure: HeartbeatFailure) => void;
  cancelled: boolean;
  ready: boolean;
  reconnecting: boolean;
  cancel: (reason?: Error) => void;
};

/** One adapter owns one audio room. Call disconnect during logout/application disposal. */
export function createNativeVoiceMedia(
  options: {
    heartbeat?: { sessionUrl: string; getAccessToken(): string; checkCredentials?(): Promise<void> };
    onDisconnected?: () => void;
    onReconnecting?: () => void;
    onReconnected?: () => void;
    channelName?: string;
    accommodationId?: string;
    channelId?: string;
    notification?: (channelName: string | undefined) => VoiceNotificationCopy;
    /** The user asked to leave: the notification's Leave action. It is a leave on purpose. */
    onLeaveRequested?: () => void;
    /** The battery exemption the session depends on was revoked or can no longer be read. The user did not choose to leave. */
    onBackgroundRevoked?: () => void;
    onBackground?: () => void;
    onError?: (error: unknown) => void;
  } = {},
): VoiceMediaPort {
  let current: Connection | undefined;
  const backgroundAccess =
    Platform.OS === 'android'
      ? createVoiceBackgroundAccess(
          () => {
            if (current) options.onBackgroundRevoked?.();
          },
          options.onError ?? (() => undefined),
        )
      : undefined;
  const ios =
    Platform.OS === 'ios' && options.accommodationId && options.channelId
      ? createIOSVoiceBackground({
          accommodationId: options.accommodationId,
          channelId: options.channelId,
          channelName: options.channelName ?? 'StayFlow',
          parkMedia: disconnect,
          onError: options.onError ?? (() => undefined),
        })
      : undefined;
  let audioOwner: Connection | undefined;
  let credentialsReady = Promise.resolve();
  let releaseCredentials: (() => void) | undefined;

  function assertCurrent(connection: Connection) {
    if (connection.cancelled || current !== connection) throw new Error('Voice connection was cancelled');
  }

  async function cleanup(connection: Connection) {
    for (const subscription of connection.subscriptions.splice(0)) subscription.remove();
    const stopHeartbeat = connection.service?.stopHeartbeat(connection.sessionKey);
    const stopService = connection.service?.stop(connection.sessionKey);
    // Invoke disconnect immediately, including while Room.connect is still pending.
    const disconnect = connection.room?.disconnect();
    const stopAudio = audioOwner === connection;
    if (stopAudio) audioOwner = undefined;
    const stop = stopAudio ? AudioSession.stopAudioSession() : Promise.resolve();
    await Promise.all([
      bounded(Promise.resolve(disconnect)),
      bounded(stop),
      bounded(Promise.resolve(stopService)),
      bounded(Promise.resolve(stopHeartbeat)),
    ]);
  }

  /**
   * Mutes the microphone of [connection]. A connection torn down meanwhile (a leave, or the room ending) has no
   * microphone left to mute, so a mute that fails racing that teardown is not a failure; on a live one it still is.
   */
  async function switchOff(connection: Connection, room: Room) {
    try {
      await ios?.end();
      await room.localParticipant.setMicrophoneEnabled(false);
    } catch (error) {
      if (connection.cancelled || current !== connection) return;
      throw error;
    }
  }

  function disconnect(): Promise<void> {
    const previous = current;
    current = undefined;
    if (!previous) return Promise.resolve();
    previous.cancelled = true;
    previous.cancel();
    return cleanup(previous);
  }

  return {
    async getAudioLevel() {
      const connection = current;
      const participant = connection?.room?.localParticipant;
      if (!connection?.ready || !participant?.isMicrophoneEnabled) return 0;
      const sender = participant.getTrackPublication(Track.Source.Microphone)?.track?.sender;
      const stats = await sender?.getStats();
      if (current !== connection || !connection.ready || !participant.isMicrophoneEnabled) return 0;
      let level = 0;
      stats?.forEach((report: { type: string; audioLevel?: unknown }) => {
        if ((report.type === 'media-source' || report.type === 'track') && typeof report.audioLevel === 'number') {
          level = Math.max(level, report.audioLevel);
        }
      });
      return Math.max(0, Math.min(1, level));
    },
    backgroundAccess,
    permissions: backgroundAccess ? createAndroidVoicePermissions(backgroundAccess) : undefined,
    background: ios?.port,
    connect(input) {
      const previousCleanup = disconnect();
      let cancel!: (reason?: Error) => void;
      const cancellation = new Promise<never>((_, reject) => {
        cancel = (reason) => reject(reason ?? new Error('Voice connection was cancelled'));
      });
      const connection: Connection = {
        cancelled: false,
        ready: false,
        reconnecting: false,
        cancel,
        sessionKey: `voice-${Date.now()}-${++sessionSequence}`,
        subscriptions: [],
        transmitGeneration: 0,
      };
      current = connection;
      const work = (async () => {
        try {
          await previousCleanup;
          assertCurrent(connection);
          if (backgroundAccess && !(await backgroundAccess.check()))
            throw new VoiceMediaError('BACKGROUND_ACCESS_DENIED', 'Allow background voice before joining');
          assertCurrent(connection);
          if (!initialized) {
            registerGlobals();
            initialized = true;
          }
          // Permissions are asked for before the join (`permissions`); a missing one fails here instead of prompting.
          if (
            Platform.OS === 'android' &&
            !(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO))
          )
            throw new VoiceMediaError('MICROPHONE_DENIED', 'Microphone permission was denied');
          assertCurrent(connection);
          if (!ios?.audioActive && AppState.currentState !== 'active')
            throw new VoiceMediaError('APP_INACTIVE', 'Open the app to join voice');
          assertCurrent(connection);
          if (Platform.OS === 'android') {
            registerVoiceRuntimeTask();
            const service = NativeModules.VoiceListening as ListeningModule | undefined;
            if (!service)
              throw new VoiceMediaError(
                'SERVICE_UNAVAILABLE',
                'Voice background service is unavailable; rebuild the Android app',
              );
            connection.service = service;
            connection.subscriptions.push(
              new NativeEventEmitter(service).addListener('voiceListeningLeave', (event: { sessionKey: string }) => {
                if (current === connection && event.sessionKey === connection.sessionKey) options.onLeaveRequested?.();
              }),
            );
            await step('SERVICE_UNAVAILABLE', () =>
              service.start(connection.sessionKey, options.notification?.(options.channelName) ?? {}),
            );
            assertCurrent(connection);
          }
          connection.subscriptions.push(
            AppState.addEventListener('change', (state) => {
              if (current !== connection) return;
              if (state === 'active') {
                if (connection.heartbeatFailure)
                  void connection.service
                    ?.getHeartbeatFailure(connection.sessionKey)
                    .then((failure) => {
                      if (failure) connection.heartbeatFailure?.(failure);
                    })
                    .catch(options.onError ?? (() => undefined));
                return;
              }
              ++connection.transmitGeneration;
              // Mute directly as well as updating the feature; its command queue may be busy.
              void connection.room?.localParticipant
                .setMicrophoneEnabled(false)
                .catch(options.onError ?? (() => undefined));
              options.onBackground?.();
            }),
          );
          if (!ios?.managed) {
            await step('AUDIO_SESSION_FAILED', () => AudioSession.startAudioSession());
            // A late audio start must be stopped unless a newer connection owns the session.
            if (!audioOwner) audioOwner = connection;
          }
          assertCurrent(connection);
          const room = new Room();
          connection.room = room;
          const interrupted = () => {
            if (current !== connection || connection.cancelled || connection.reconnecting) return;
            connection.reconnecting = true;
            ++connection.transmitGeneration;
            void room.localParticipant.setMicrophoneEnabled(false).catch(options.onError ?? (() => undefined));
            options.onReconnecting?.();
          };
          const recovered = () => {
            if (current !== connection || connection.cancelled || !connection.reconnecting) return;
            connection.reconnecting = false;
            options.onReconnected?.();
          };
          const ended = (reason?: DisconnectReason) => {
            if (current !== connection || connection.cancelled) return;
            // Before the join completed this is the SDK ending a failed attempt (it emits it, then rejects
            // room.connect). The join reports that failure itself; telling the app the media was hung up would
            // make it leave silently, and record an ordinary leave instead of the step that failed.
            if (!connection.ready)
              connection.cancel(
                new VoiceMediaError('CONNECT_FAILED', 'Voice connection ended before it was established', {
                  cause: reason,
                }),
              );
            // Invalidate the owner and detach handlers before intentional SDK teardown.
            void disconnect().catch(options.onError ?? (() => undefined));
            if (connection.ready) options.onDisconnected?.();
          };
          const remoteMuted = (_publication: unknown, participant: { identity: string }) => {
            ios?.remoteMuted(participant.identity, room.remoteParticipants.values());
          };
          const remoteActive = () => ios?.connected(room.remoteParticipants.values());
          room.on(RoomEvent.TrackUnmuted, remoteActive);
          room.on(RoomEvent.TrackSubscribed, remoteActive);
          room.on(RoomEvent.TrackMuted, remoteMuted);
          room.on(RoomEvent.ParticipantDisconnected, (participant) => remoteMuted(null, participant));
          room.on(RoomEvent.Disconnected, ended);
          room.on(RoomEvent.Reconnecting, interrupted);
          room.on(RoomEvent.SignalReconnecting, interrupted);
          room.on(RoomEvent.Reconnected, recovered);
          connection.subscriptions.push({
            remove() {
              room.off(RoomEvent.TrackUnmuted, remoteActive);
              room.off(RoomEvent.TrackSubscribed, remoteActive);
              room.off(RoomEvent.TrackMuted, remoteMuted);
              room.off(RoomEvent.Disconnected, ended);
              room.off(RoomEvent.Reconnecting, interrupted);
              room.off(RoomEvent.SignalReconnecting, interrupted);
              room.off(RoomEvent.Reconnected, recovered);
            },
          });
          await step('CONNECT_FAILED', () => room.connect(input.url, input.token));
          assertCurrent(connection);
          await step('CONNECT_FAILED', () => room.localParticipant.setMicrophoneEnabled(false));
          assertCurrent(connection);
          connection.ready = true;
          ios?.connected(room.remoteParticipants.values());
        } catch (error) {
          if (current === connection) current = undefined;
          // Compensate when the SDK resolves after cancellation, without touching a newer room.
          await cleanup(connection).catch(() => undefined);
          throw error;
        }
      })();
      return Promise.race([work, cancellation]);
    },
    async setTransmitting(enabled) {
      const connection = current;
      if (!connection?.ready || !connection.room) {
        if (!enabled) return;
        throw new Error('Voice media is not connected');
      }
      if (enabled && connection.reconnecting) throw new Error('Voice media is reconnecting');
      if (enabled && AppState.currentState !== 'active') throw new Error('Open the app to transmit');
      const { room } = connection;
      const transmitGeneration = ++connection.transmitGeneration;
      if (!enabled) return switchOff(connection, room);
      await ios?.begin();
      if (connection.cancelled || current !== connection || transmitGeneration !== connection.transmitGeneration) {
        await ios?.end();
        throw new Error('Voice transmission was interrupted');
      }
      await room.localParticipant.setMicrophoneEnabled(true);
      if (
        connection.reconnecting ||
        AppState.currentState !== 'active' ||
        transmitGeneration !== connection.transmitGeneration
      ) {
        await room.localParticipant.setMicrophoneEnabled(false);
        throw new Error('Voice transmission was interrupted');
      }
      if (connection.cancelled || current !== connection) {
        await cleanup(connection);
        throw new Error('Voice connection was cancelled');
      }
    },
    disconnect,
    ...(Platform.OS === 'android'
      ? {
          async startHeartbeat(input: Parameters<NonNullable<VoiceMediaPort['startHeartbeat']>>[0]) {
            const connection = current;
            if (!connection?.ready || !connection.service || !options.heartbeat)
              throw new Error('Native heartbeat is unavailable');
            await credentialsReady;
            assertCurrent(connection);
            let handled = false;
            connection.heartbeatFailure = (failure) => {
              if (
                current !== connection ||
                connection.cancelled ||
                failure.sessionKey !== connection.sessionKey ||
                handled
              )
                return;
              handled = true;
              if (failure.reason === 'leave') options.onLeaveRequested?.();
              else
                input.onFailure(
                  failure.status
                    ? new ApiRequestError({ kind: 'http', status: failure.status, message: failure.message })
                    : new Error(failure.message),
                );
            };
            const events = new NativeEventEmitter(connection.service);
            connection.subscriptions.push(
              events.addListener('voiceListeningHeartbeatFailed', connection.heartbeatFailure),
            );
            connection.subscriptions.push(
              events.addListener('voiceListeningCredentialCheck', (event: { sessionKey: string }) => {
                if (current !== connection || connection.cancelled || event.sessionKey !== connection.sessionKey)
                  return;
                void options.heartbeat?.checkCredentials?.().catch(options.onError ?? (() => undefined));
              }),
            );
            await connection.service.startHeartbeat(
              connection.sessionKey,
              `${options.heartbeat.sessionUrl}/${encodeURIComponent(input.sessionId)}/heartbeat`,
              options.heartbeat.getAccessToken(),
              input.sessionId,
              input.intervalMs,
              input.leaseMs,
              input.leaseDeadlineMs,
            );
            assertCurrent(connection);
            const failure = await connection.service.getHeartbeatFailure(connection.sessionKey);
            if (failure) connection.heartbeatFailure(failure);
          },
          async pauseHeartbeat() {
            if (!releaseCredentials)
              credentialsReady = new Promise<void>((resolve) => {
                releaseCredentials = resolve;
              });
            const connection = current;
            if (connection?.heartbeatFailure) await connection.service?.pauseHeartbeat(connection.sessionKey);
          },
          async resumeHeartbeat() {
            const connection = current;
            try {
              if (connection?.heartbeatFailure && options.heartbeat)
                await connection.service?.resumeHeartbeat(connection.sessionKey, options.heartbeat.getAccessToken());
            } finally {
              releaseCredentials?.();
              releaseCredentials = undefined;
            }
          },
        }
      : {}),
  };
}

import { createConversationSubscription } from '@repo/entities/conversation';
import { voiceSessionsPath, voiceSessionKeys } from '@repo/entities/voice-session';
import { createVoiceParticipation } from '@repo/features/participate-voice-channel';
import { createPushDeviceRegistration } from '@repo/features/push-device-registration';
import { apiErrorCode, createEventStreamClient } from '@repo/shared/api';
import type { VoiceMediaPort, VoicePermission, PushTokenPort, StoragePort } from '@repo/shared/platform';
import type { Locale } from '@repo/shared/i18n';
import type { AppRuntime } from './runtime';
import { createVoiceRecovery } from './voice-recovery';

export interface ChannelAdmission {
  verifyAccess(): Promise<void>;
  isVerified(): boolean;
  onRejected?(): void;
}

export interface CommunicationPlatform {
  createMedia(options?: {
    onDisconnected?: () => void;
    onReconnecting?: () => void;
    onReconnected?: () => void;
    channelName?: string;
    accommodationId?: string;
    channelId?: string;
    onLeaveRequested?: () => void;
    onBackgroundRevoked?: () => void;
    onBackground?: () => void;
    onError?: (error: unknown) => void;
    heartbeat?: { sessionUrl: string; getAccessToken(): string; checkCredentials(): Promise<void> };
  }): VoiceMediaPort;
  streamFetch: typeof fetch;
  push?: { tokens: PushTokenPort; storage: StoragePort; createDeviceId(): string; getLanguage?: () => Locale };
}

/** Scoped resources are explicitly opened by a consumer, never by the empty host. */
export function createCommunicationRuntime(runtime: AppRuntime, baseUrl: string, platform: CommunicationPlatform) {
  const voiceActivity = new Set<() => boolean>();
  /**
   * Channels whose voice the user left on purpose (the "Rời kênh" action or the notification's). The record outlives
   * every channel resource and screen, so a resource rebuilt after the app was backgrounded does not undo it. It ends
   * when the user asks to be in the channel again: by opening it, or by joining.
   */
  const left = new Set<string>();
  const leftKey = (scope: string, accommodationId: string, channelId: string) =>
    `${scope}/${accommodationId}/${channelId}`;
  function requireScope() {
    if (runtime.isTransitioning || runtime.resources.cleaning) throw new Error('Session transition is in progress');
    const scope = runtime.getSessionScope();
    if (!scope) throw new Error('A session is required');
    return scope;
  }
  return {
    isBusy: () => [...voiceActivity].some((busy) => busy()),
    /** The user opens the channel again, which asks to be in its voice once more. */
    forgetLeave(accommodationId: string, channelId: string) {
      const scope = runtime.getSessionScope();
      if (scope) left.delete(leftKey(scope, accommodationId, channelId));
    },
    channel(accommodationId: string, channelId: string, channelName?: string, admission?: ChannelAdmission) {
      const scope = requireScope();
      const generation = runtime.resources.generation;
      let disposed = false;
      const current = () =>
        !disposed && runtime.getSessionScope() === scope && runtime.resources.generation === generation;
      const userLeft = leftKey(scope, accommodationId, channelId);
      const assertCurrent = () => {
        if (runtime.isTransitioning || runtime.resources.cleaning || !current())
          throw new Error('Channel session changed');
      };
      const reportError = (error: unknown) => {
        if (current() && apiErrorCode(error) === 'WORK_SHIFT_REQUIRED') admission?.onRejected?.();
        runtime.reportError(error);
      };
      const rethrowFailure = (error: unknown): never => {
        reportError(error);
        throw error;
      };
      const media = platform.createMedia({
        channelName,
        accommodationId,
        channelId,
        onError: reportError,
        heartbeat: {
          sessionUrl: `${baseUrl.replace(/\/$/, '')}${voiceSessionsPath(accommodationId, channelId)}`,
          getAccessToken: () => {
            if (!current() || !runtime.sessionStore.getState().session) throw new Error('Voice session changed');
            return runtime.sessionStore.getState().session!.accessToken;
          },
          async checkCredentials() {
            if (!current() || runtime.resources.cleaning || runtime.isTransitioning) return;
            const session = runtime.sessionStore.getState().session;
            if (session && runtime.sessionStore.accessRemainingMs() <= 60_000) await runtime.refreshSession.refresh();
          },
        },
        onDisconnected: () => {
          if (current()) void voice.mediaDisconnected().catch(runtime.reportError);
        },
        onReconnecting: () => {
          if (current()) voice.mediaReconnecting();
        },
        onReconnected: () => {
          if (current()) voice.mediaReconnected();
        },
        onLeaveRequested: () => {
          if (!current()) return;
          recovery.stop();
          left.add(userLeft);
          void voice.leave('user').catch(runtime.reportError);
        },
        // The session ends, but it is not a leave on purpose: the next open of the channel joins again and asks again.
        onBackgroundRevoked: () => {
          recovery.stop();
          if (current()) void voice.leave().catch(runtime.reportError);
        },
        onBackground: () => {
          if (current() && voice.store.getState().phase === 'connected')
            void voice.setTransmitting(false).catch(runtime.reportError);
        },
      });
      const refreshVoice = async () => {
        if (current())
          await runtime.queryClient.invalidateQueries({
            queryKey: voiceSessionKeys.channel(scope, accommodationId, channelId),
          });
      };
      const voice = createVoiceParticipation({
        client: runtime.createScopedClient(
          scope,
          () => true,
          () => runtime.resources.cleaning,
        ),
        media,
        accommodationId,
        channelId,
        onChanged: refreshVoice,
        onError: reportError,
        waitForCredentials: (signal) => runtime.waitForCredentials(scope, signal),
        now: runtime.sessionStore.now,
        beforeJoin: admission
          ? async (signal) => {
              await runtime.waitForCredentials(scope, signal);
              assertCurrent();
              await admission.verifyAccess();
              assertCurrent();
            }
          : undefined,
        onInterrupted: admission ? () => recovery.start() : undefined,
      });
      const recovery = createVoiceRecovery({
        reconnect: voice.reconnect,
        stop: voice.leave,
        current: () => current() && !left.has(userLeft),
        onError: reportError,
      });
      const isVoiceActive = () => voice.store.getState().phase !== 'idle';
      voiceActivity.add(isVoiceActive);
      const streamClient = createEventStreamClient({
        baseUrl,
        fetcher: platform.streamFetch,
        telemetry: runtime.telemetry,
        getHeaders: () => {
          if (!current() || runtime.resources.cleaning) throw new Error('Channel session changed');
          return { Authorization: `Bearer ${runtime.sessionStore.getState().session?.accessToken ?? ''}` };
        },
      });
      const subscription = createConversationSubscription({
        client: streamClient,
        queryClient: runtime.queryClient,
        sessionScope: scope,
        accommodationId,
        channelId,
        onResync: () => {
          void refreshVoice().catch(runtime.reportError);
        },
        onError: reportError,
      });
      // Rotation stops every stream; only one the consumer opened comes back with the new bearer.
      let streaming = false;
      const restart = () => {
        if (streaming && current()) void subscription.start().catch(runtime.reportError);
      };
      const unregisterStream = runtime.resources.register({ kind: 'stream', stop: subscription.stop, restart });
      const unregisterVoice = runtime.resources.register({
        kind: 'voice',
        stop: () => {
          recovery.stop();
          return voice.leave();
        },
        beforeRotate: media.pauseHeartbeat,
        afterRotate: media.resumeHeartbeat,
      });
      const unsubscribeSession = runtime.sessionStore.subscribe(() => {
        if (!current()) void voice.leave().catch(runtime.reportError);
      });
      return {
        voice: {
          ...voice,
          backgroundAccess: media.backgroundAccess,
          getAudioLevel: media.getAudioLevel,
          // Background access is one of the permissions the join itself asks for (`voice.permissions`).
          join: () => {
            assertCurrent();
            recovery.stop();
            left.delete(userLeft);
            return voice.join().catch(rethrowFailure);
          },
          // What opening the channel does: it joins, unless the user left on purpose and has not asked to come back.
          joinOnOpen: () => {
            assertCurrent();
            return left.has(userLeft) ? Promise.resolve() : voice.join().catch(rethrowFailure);
          },
          // Every leave the screen offers (header, permission sheet) is the user's own.
          leave: () => {
            recovery.stop();
            left.add(userLeft);
            return voice.leave('user');
          },
          requestPermission: (permission: VoicePermission) => {
            assertCurrent();
            return voice.requestPermission(permission);
          },
          skipPermission: (permission: VoicePermission) => {
            assertCurrent();
            return voice.skipPermission(permission);
          },
          setTransmitting: (enabled: boolean) => {
            assertCurrent();
            if (enabled && admission && !admission.isVerified()) throw new Error('Communication is unavailable');
            return voice.setTransmitting(enabled).catch(rethrowFailure);
          },
        },
        startStream() {
          assertCurrent();
          streaming = true;
          restart();
        },
        stopStream() {
          streaming = false;
          subscription.stop();
        },
        async dispose() {
          recovery.stop();
          disposed = true;
          streaming = false;
          media.backgroundAccess?.dispose();
          unsubscribeSession();
          subscription.stop();
          unregisterStream();
          unregisterVoice();
          try {
            await voice.leave();
          } finally {
            voiceActivity.delete(isVoiceActive);
          }
        },
      };
    },
    push(accommodationId: string, canRegister: () => boolean = () => true) {
      const scope = requireScope();
      const generation = runtime.resources.generation;
      let disposed = false;
      if (!platform.push) throw new Error('Native Android push is unavailable on this platform');
      const registration = createPushDeviceRegistration({
        client: runtime.createScopedClient(
          scope,
          (method) => method !== 'PUT' || canRegister(),
          () => runtime.resources.cleaning,
        ),
        accommodationId,
        ...platform.push,
        canRegister,
        onError: runtime.reportError,
        waitForCredentials: (signal) => runtime.waitForCredentials(scope, signal),
      });
      const unregister = runtime.resources.register({ kind: 'push', stop: registration.revoke });
      return {
        register() {
          if (
            runtime.isTransitioning ||
            runtime.resources.cleaning ||
            disposed ||
            runtime.getSessionScope() !== scope ||
            runtime.resources.generation !== generation
          )
            throw new Error('Push session changed');
          return registration.register();
        },
        async revoke() {
          disposed = true;
          unregister();
          await registration.revoke();
        },
      };
    },
  };
}

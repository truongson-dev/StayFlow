import { createConversationSubscription } from '@repo/entities/conversation';
import { voiceSessionKeys } from '@repo/entities/voice-session';
import { createVoiceParticipation } from '@repo/features/participate-voice-channel';
import { createPushDeviceRegistration } from '@repo/features/push-device-registration';
import { createEventStreamClient } from '@repo/shared/api';
import type { VoiceMediaPort, PushTokenPort, StoragePort } from '@repo/shared/platform';
import { getUiLanguage } from '../../shared/platform';
import type { AppRuntime } from './runtime';

export interface CommunicationPlatform {
  createMedia(): VoiceMediaPort;
  streamFetch: typeof fetch;
  push?: { tokens: PushTokenPort; storage: StoragePort; createDeviceId(): string };
}

/** Scoped resources are explicitly opened by a consumer, never by the empty host. */
export function createCommunicationRuntime(runtime: AppRuntime, baseUrl: string, platform: CommunicationPlatform) {
  const voiceActivity = new Set<() => boolean>();
  function requireScope() {
    if (runtime.isTransitioning || runtime.resources.cleaning) throw new Error('Session transition is in progress');
    const scope = runtime.getSessionScope();
    if (!scope) throw new Error('A session is required');
    return scope;
  }
  return {
    isBusy: () => [...voiceActivity].some((busy) => busy()),
    channel(accommodationId: string, channelId: string) {
      const scope = requireScope();
      const generation = runtime.resources.generation;
      let disposed = false;
      let streamRequested = false;
      const current = () =>
        !disposed && runtime.getSessionScope() === scope && runtime.resources.generation === generation;
      const assertCurrent = () => {
        if (runtime.isTransitioning || runtime.resources.cleaning || !current())
          throw new Error('Channel session changed');
      };
      const media = platform.createMedia();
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
        onError: runtime.reportError,
        waitForCredentials: (signal) => runtime.waitForCredentials(scope, signal),
        now: runtime.sessionStore.now,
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
        onError: runtime.reportError,
      });
      const restart = () => {
        if (streamRequested && current()) void subscription.start().catch(runtime.reportError);
      };
      const unregisterStream = runtime.resources.register({ kind: 'stream', stop: subscription.stop, restart });
      const unregisterVoice = runtime.resources.register({ kind: 'voice', stop: voice.leave });
      return {
        voice: {
          ...voice,
          join: () => {
            assertCurrent();
            return voice.join();
          },
          setTransmitting: (enabled: boolean) => {
            assertCurrent();
            return voice.setTransmitting(enabled);
          },
        },
        startStream() {
          assertCurrent();
          streamRequested = true;
          restart();
        },
        stopStream() {
          streamRequested = false;
          subscription.stop();
        },
        async dispose() {
          disposed = true;
          streamRequested = false;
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
    push(accommodationId: string) {
      const scope = requireScope();
      const generation = runtime.resources.generation;
      let disposed = false;
      if (!platform.push) throw new Error('Native Android push is unavailable on this platform');
      const registration = createPushDeviceRegistration({
        client: runtime.createScopedClient(
          scope,
          () => true,
          () => runtime.resources.cleaning,
        ),
        accommodationId,
        ...platform.push,
        onError: runtime.reportError,
        waitForCredentials: (signal) => runtime.waitForCredentials(scope, signal),
        getLanguage: getUiLanguage,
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

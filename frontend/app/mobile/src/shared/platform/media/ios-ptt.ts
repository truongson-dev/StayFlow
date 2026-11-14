import { requireOptionalNativeModule } from 'expo';
import { AppState } from 'react-native';
import type { VoiceBackgroundEvent, VoiceBackgroundPort, VoiceBackgroundRegistration } from '@repo/shared/platform';

type NativeEvent = {
  type: string;
  channelUUID?: string;
  token?: string;
  participantIdentity?: string;
  wakeId?: string;
};
interface NativePtt {
  isPttSupported(): boolean;
  startPttObserving(): void;
  preparePtt(
    scope: string,
    channel: string,
    name: string,
    expiresAt: string,
  ): Promise<{ deviceId: string; channelUUID: string; token: string }>;
  leavePtt(): Promise<void>;
  beginPtt(): Promise<void>;
  endPtt(): Promise<void>;
  endReceivingPtt(): Promise<void>;
  pttConnected(): Promise<void>;
  pttBackground(background: boolean): Promise<void>;
  pttExpiry(expiresAt: string): Promise<void>;
  drainPttEvents(): NativeEvent[];
  addListener(name: 'onPttEvent', listener: (event: NativeEvent) => void): { remove(): void };
}

/** OS lifetime only. Shared feature owns registration/revoke, authorization and RTC renewal. */
export function createIOSVoiceBackground(options: {
  accommodationId: string;
  channelId: string;
  channelName: string;
  parkMedia(): Promise<void>;
  onError(error: unknown): void;
}) {
  const native = requireOptionalNativeModule<NativePtt>('StayFlowIOSServices');
  if (!native?.isPttSupported()) return undefined;
  let managed = false;
  let revision = 0;
  let audioActive = false;
  let channelUuid: string | null = null;
  const incoming = new Set<string>();
  const wakeIds = new Set<string>();
  const listeners = new Set<(event: VoiceBackgroundEvent) => void>();
  const emit = (event: VoiceBackgroundEvent) => {
    for (const listener of listeners) listener(event);
  };
  function receive(event: NativeEvent) {
    if (!managed || (event.channelUUID && event.channelUUID !== channelUuid)) return;
    switch (event.type) {
      case 'incoming':
        if (event.participantIdentity) incoming.add(event.participantIdentity);
        if (event.wakeId) wakeIds.add(event.wakeId);
        if (audioActive) {
          for (const wakeId of wakeIds) emit({ type: 'wake', wakeId });
          wakeIds.clear();
        }
        break;
      case 'audio-active':
        audioActive = true;
        if (wakeIds.size) {
          for (const wakeId of wakeIds) emit({ type: 'wake', wakeId });
          wakeIds.clear();
        } else emit({ type: 'wake' });
        break;
      case 'audio-inactive':
        audioActive = false;
        if (AppState.currentState !== 'active') emit({ type: 'standby' });
        break;
      case 'left':
        managed = false;
        audioActive = false;
        emit({ type: 'left' });
        break;
      case 'transmit-end':
        emit({ type: 'transmit-end' });
        break;
      case 'token':
        if (event.token) emit({ type: 'token', token: event.token });
        break;
    }
  }
  let subscription: { remove(): void } | undefined;
  let appState: { remove(): void } | undefined;
  const port: VoiceBackgroundPort = {
    async prepare(expiry) {
      const epoch = ++revision;
      const result = await native!.preparePtt(options.accommodationId, options.channelId, options.channelName, expiry);
      if (epoch !== revision) {
        await native!.leavePtt();
        throw new Error('PTT registration was cancelled');
      }
      managed = true;
      channelUuid = result.channelUUID;
      subscription ??= native!.addListener('onPttEvent', receive);
      native!.startPttObserving();
      appState ??= AppState.addEventListener('change', (state) => stateChanged(state === 'active'));
      for (const event of native!.drainPttEvents()) receive(event);
      return {
        deviceId: result.deviceId,
        channelUuid: result.channelUUID,
        token: result.token,
      } satisfies VoiceBackgroundRegistration;
    },
    setExpiry: (expiry) => native!.pttExpiry(expiry),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    parkMedia: options.parkMedia,
    async leave() {
      ++revision;
      managed = false;
      audioActive = false;
      channelUuid = null;
      incoming.clear();
      wakeIds.clear();
      subscription?.remove();
      subscription = undefined;
      appState?.remove();
      appState = undefined;
      await native!.leavePtt();
    },
  };
  function stateChanged(active: boolean) {
    if (!managed) return;
    void native!.pttBackground(!active).catch(options.onError);
    if (active) emit({ type: 'foreground' });
    else if (!audioActive) emit({ type: 'standby' });
  }
  return {
    port,
    get managed() {
      return managed;
    },
    get audioActive() {
      return audioActive;
    },
    async begin() {
      if (managed) await native!.beginPtt();
    },
    async end() {
      if (managed) await native!.endPtt();
    },
    stateChanged,
    connected(participants: Iterable<{ identity: string; isMicrophoneEnabled: boolean }>) {
      if (!managed || !audioActive) return;
      // A receiver waking after the sender already released the button must not
      // hold an empty audio session open merely because a push was delivered.
      const speaking = [...participants].filter((participant) => participant.isMicrophoneEnabled);
      if (speaking.length) void native!.pttConnected().catch(options.onError);
      // Until a sender publishes, the native startup timeout remains in force.
      // Readiness ACK intentionally precedes publication; an empty room here
      // does not mean the incoming PTT request should be discarded.
    },
    remoteMuted(identity: string, participants: Iterable<{ identity: string; isMicrophoneEnabled: boolean }>) {
      if (!managed || !audioActive || !incoming.has(identity)) return;
      incoming.delete(identity);
      if (![...participants].some((participant) => participant.isMicrophoneEnabled))
        void native!.endReceivingPtt().catch(options.onError);
    },
  };
}

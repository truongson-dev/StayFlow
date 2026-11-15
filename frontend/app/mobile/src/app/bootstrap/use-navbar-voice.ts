import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import type { createVoiceParticipation } from '@repo/features/participate-voice-channel';
import type { VoiceBackgroundAccessPort } from '@repo/shared/platform';

const idle = { phase: 'idle' as const, transmitting: false, ended: false };
const idleState = () => idle;
const allowedAccess = () => 'allowed' as const;
const noSubscription = () => () => undefined;
type Voice = ReturnType<typeof createVoiceParticipation> & {
  backgroundAccess?: VoiceBackgroundAccessPort;
  getAudioLevel?: () => Promise<number>;
};

/** App owns the lifetime of a navbar press, including navigation and background cancellation. */
export function useNavbarVoice(
  voice: Voice | undefined,
  enabled: boolean,
  screenKey: unknown,
  isWorkspaceReady: () => boolean = () => true,
) {
  const state = useSyncExternalStore(voice?.store.subscribe ?? noSubscription, voice?.store.getState ?? idleState);
  const access = useSyncExternalStore(
    voice?.backgroundAccess?.subscribe ?? noSubscription,
    voice?.backgroundAccess?.getState ?? allowedAccess,
  );
  const holding = useRef<Voice | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const stop = useCallback(() => {
    if (!voice || holding.current !== voice) return;
    holding.current = null;
    setStarting(false);
    void voice.setTransmitting(false).catch(setError);
  }, [voice]);
  const canTalk = enabled && state.phase === 'connected' && access === 'allowed';
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') stop();
    });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', stop) : undefined;
    return () => {
      subscription.remove();
      blur?.remove();
      stop();
    };
  }, [stop]);
  useEffect(() => {
    if (!canTalk) stop();
  }, [canTalk, stop]);
  useEffect(() => stop, [screenKey, stop]);
  useEffect(() => {
    setError(null);
  }, [voice]);
  function start() {
    if (
      !isWorkspaceReady() ||
      !canTalk ||
      !voice ||
      holding.current ||
      AppState.currentState !== 'active' ||
      voice.store.getState().phase !== 'connected'
    )
      return;
    holding.current = voice;
    setStarting(true);
    setError(null);
    void voice
      .setTransmitting(true)
      .then(() => {
        if (holding.current === voice) setStarting(false);
      })
      .catch((reason) => {
        setError(reason);
        stop();
      });
  }
  return {
    channelSelected: Boolean(voice),
    canTalk,
    transmitting: state.transmitting,
    // A permission question waits for the user, not for a connection.
    connecting: state.phase === 'joining' || state.phase === 'reconnecting',
    starting,
    getAudioLevel: voice?.getAudioLevel,
    start,
    stop,
    error,
  };
}

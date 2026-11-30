import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { apiErrorCode, createEventStreamClient, type HttpClient } from '@repo/shared/api';
import { createProcessActivitySubscription, processMapQueryOptions } from '@repo/entities/process-map';
import type { Message } from '@repo/shared/i18n';
import { processStreamErrorMessage } from '../../pages/process-map';
import type { PlatformRuntime } from '../providers/platform-runtime';

/**
 * Live activity of one process runs only while its screen is open, the app is in the foreground and the installation
 * sends its work to DiFlow: with analysis off there is nothing to stream, and the screen says so instead (R7-android-02).
 */
export function useProcessActivity(options: {
  runtime: PlatformRuntime;
  client: HttpClient;
  scope: string;
  accommodationId: string;
  processId: string | null;
  baseUrl: string;
  enabled: boolean;
  isWorkspaceReady?: () => boolean;
  onDutyRejected?: () => void;
}) {
  const { runtime, client, scope, accommodationId, processId, baseUrl } = options;
  const admission = useRef({ isReady: options.isWorkspaceReady, reject: options.onDutyRejected });
  admission.current = { isReady: options.isWorkspaceReady, reject: options.onDutyRejected };
  // The screen's own read of the map, shared through the cache: it tells whether DiFlow is connected at all.
  const map = useQuery({
    ...processMapQueryOptions(client, scope, accommodationId, processId ?? ''),
    enabled: options.enabled && processId !== null,
  });
  const enabled = options.enabled && processId !== null && map.data?.analysisEnabled === true;
  // A Message, not text: the consumer translates it so a language switch applies.
  const [error, setError] = useState<Message | null>(null);
  const [availability, setAvailability] = useState(0);
  useEffect(() => {
    if (!enabled || processId === null) return;
    if (runtime.isTransitioning || runtime.resources.cleaning) {
      const timer = setTimeout(() => setAvailability((value) => value + 1), 50);
      return () => clearTimeout(timer);
    }
    let disposed = false;
    const generation = runtime.resources.generation;
    const current = () =>
      !disposed &&
      (admission.current.isReady?.() ?? true) &&
      runtime.getSessionScope() === scope &&
      runtime.resources.generation === generation;
    const ready = () => current() && !runtime.isTransitioning && !runtime.resources.cleaning;
    const report = (failure: unknown) => {
      if (!current()) return;
      if (apiErrorCode(failure) === 'WORK_SHIFT_REQUIRED') admission.current.reject?.();
      setError(processStreamErrorMessage(failure));
    };
    const stream = createProcessActivitySubscription({
      client: createEventStreamClient({
        baseUrl,
        fetcher: expoFetch as typeof fetch,
        telemetry: runtime.telemetry,
        getHeaders: () => {
          if (!ready()) throw new Error('Process activity session changed');
          return { Authorization: `Bearer ${runtime.sessionStore.getState().session!.accessToken}` };
        },
      }),
      queryClient: runtime.queryClient,
      sessionScope: scope,
      accommodationId,
      processId,
      onError: report,
    });
    const start = () => {
      if (ready() && AppState.currentState === 'active') {
        setError(null);
        void stream.start().catch(report);
      }
    };
    const unregister = runtime.resources.register({ kind: 'stream', stop: stream.stop, restart: start });
    start();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') start();
      else stream.stop();
    });
    return () => {
      disposed = true;
      appState.remove();
      unregister();
      stream.stop();
    };
  }, [runtime, scope, accommodationId, processId, baseUrl, enabled, availability]);
  return { error: enabled ? error : null };
}

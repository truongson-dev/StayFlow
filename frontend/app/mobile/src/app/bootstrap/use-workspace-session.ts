import { useState, useSyncExternalStore } from 'react';
import { appConfig } from '../config';
import type { PlatformRuntime } from '../providers/platform-runtime';

/** The signed-in session this workspace was mounted for: its scope, scoped client and media credentials. */
export function useWorkspaceSession(runtime: PlatformRuntime) {
  const sessionState = useSyncExternalStore(runtime.sessionStore.subscribe, runtime.sessionStore.getState);
  const transition = useSyncExternalStore(runtime.subscribeTransition, runtime.getTransition);
  const imageHeaders: Record<string, string> = sessionState.session
    ? { Authorization: `Bearer ${sessionState.session.accessToken}` }
    : {};
  const apiBaseUrl = appConfig.apiBaseUrl.replace(/\/$/, '');
  const [scope] = useState(() => runtime.getSessionScope()!);
  const [client] = useState(() => runtime.createScopedClient(scope));
  return { session: sessionState.session, transition, imageHeaders, apiBaseUrl, scope, client };
}

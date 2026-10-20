import { createStore } from 'zustand/vanilla';
import { elapsedDeadline, monotonicNow } from '@repo/shared/lib';
import type { AuthenticatedSession, GuestSession } from './types';

export interface SessionState {
  session: AuthenticatedSession | GuestSession | null;
  credentialKind: 'human' | 'guest' | null;
  timing: { accessDeadline: number } | null;
  /** A local generation, never an API identity or an access token. */
  revision: number;
  scopeId: number;
  rotate: (expectedRevision: number, session: AuthenticatedSession, requestStarted?: number) => boolean;
  establish: {
    (session: AuthenticatedSession, kind?: 'human', requestStarted?: number): void;
    (session: GuestSession, kind: 'guest'): void;
  };
  clear: () => void;
}

/** One instance per app lifecycle; /me remains server state in TanStack Query. */
export function createSessionStore(now: () => number = monotonicNow) {
  function timing(session: Pick<AuthenticatedSession, 'expiresAt' | 'serverTime'>, started: number) {
    return {
      accessDeadline: elapsedDeadline(session.expiresAt, session.serverTime, started),
    };
  }
  const store = createStore<SessionState>()((set, get) => ({
    session: null,
    credentialKind: null,
    timing: null,
    revision: 0,
    scopeId: 0,
    rotate: (expectedRevision, session, requestStarted = now()) => {
      if (get().revision !== expectedRevision || get().session === null || get().credentialKind === 'guest')
        return false;
      const nextTiming = timing(session, requestStarted);
      set((state) => ({ session, timing: nextTiming, revision: state.revision + 1 }));
      return true;
    },
    establish: (
      session: AuthenticatedSession | GuestSession,
      credentialKind: 'human' | 'guest' = 'human',
      requestStarted: number = now(),
    ) => {
      let nextTiming: SessionState['timing'] = null;
      if (credentialKind === 'human') {
        if (!('serverTime' in session) || typeof session.serverTime !== 'string')
          throw new Error('Human session requires server timing');
        nextTiming = timing({ expiresAt: session.expiresAt, serverTime: session.serverTime }, requestStarted);
      }
      set((state) => ({
        session,
        credentialKind,
        timing: nextTiming,
        revision: state.revision + 1,
        scopeId: state.scopeId + 1,
      }));
    },
    clear: () =>
      set((state) => ({
        session: null,
        credentialKind: null,
        timing: null,
        revision: state.revision + 1,
        scopeId: state.scopeId + 1,
      })),
  }));
  return Object.assign(store, {
    now,
    accessRemainingMs: () => {
      const timing = store.getState().timing;
      return timing ? Math.max(0, timing.accessDeadline - now()) : 0;
    },
  });
}

export type SessionStore = ReturnType<typeof createSessionStore>;

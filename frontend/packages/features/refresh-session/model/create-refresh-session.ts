import type { QueryClient } from '@tanstack/react-query';
import type { AuthenticatedSession, SessionStore } from '@repo/entities/session';
import { ApiRequestError, type HttpClient } from '@repo/shared/api';
import { requestSessionRefresh } from '../api/refresh-session-api';

export interface RefreshSessionDependencies {
  client: HttpClient;
  sessionStore: SessionStore;
  queryClient: QueryClient;
}

export class RefreshSupersededError extends Error {
  constructor() {
    super('Refresh was superseded by a newer session transition');
    this.name = 'RefreshSupersededError';
  }
}

/** Backend rotates single-use refresh tokens; coalesce concurrent refresh requests. */
export function createRefreshSession({ client, sessionStore, queryClient }: RefreshSessionDependencies) {
  let inFlight: Promise<AuthenticatedSession> | null = null;
  let inFlightRevision: number | null = null;
  async function exchange(revision: number, refreshToken: string): Promise<AuthenticatedSession> {
    try {
      const requestStarted = sessionStore.now();
      const result = await requestSessionRefresh(client, refreshToken);
      if (!sessionStore.getState().rotate(revision, result, requestStarted)) throw new RefreshSupersededError();
      return result;
    } catch (error: unknown) {
      if (sessionStore.getState().revision !== revision) throw new RefreshSupersededError();
      // A successful but malformed reply has already consumed this single-use credential.
      // Retrying it would revoke the family as a replay; never persist an unusable replacement.
      if (
        error instanceof ApiRequestError &&
        ((error.error.kind === 'http' && error.error.status === 401) || error.error.kind === 'validation')
      ) {
        sessionStore.getState().clear();
        const clearedRevision = sessionStore.getState().revision;
        await queryClient.cancelQueries();
        if (sessionStore.getState().revision === clearedRevision) queryClient.clear();
      }
      throw error;
    }
  }
  return {
    refresh(): Promise<AuthenticatedSession> {
      const { session, revision, credentialKind } = sessionStore.getState();
      if (credentialKind === 'guest' || !session?.refreshToken)
        return Promise.reject(new Error('No refreshable session'));
      if (inFlight && inFlightRevision === revision) return inFlight;
      inFlightRevision = revision;
      const request = exchange(revision, session.refreshToken);
      inFlight = request;
      void request.then(
        () => {
          if (inFlight === request) inFlight = null;
        },
        () => {
          if (inFlight === request) inFlight = null;
        },
      );
      return request;
    },
  };
}

export type RefreshSession = ReturnType<typeof createRefreshSession>;

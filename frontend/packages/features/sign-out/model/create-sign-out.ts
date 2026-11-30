import type { QueryClient } from '@tanstack/react-query';
import type { SessionStore } from '@repo/entities/session';
import type { HttpClient } from '@repo/shared/api';
import { requestSignOut } from '../api/sign-out-api';

export interface SignOutDependencies {
  client: HttpClient;
  sessionStore: SessionStore;
  queryClient: QueryClient;
}

export function createSignOut({ client, sessionStore, queryClient }: SignOutDependencies) {
  return {
    async signOut(): Promise<void> {
      if (sessionStore.getState().credentialKind === 'guest') throw new Error('Guest sessions must leave locally');
      const token = sessionStore.getState().session?.accessToken;
      // Local logout is immediate, even when the server is unreachable.
      sessionStore.getState().clear();
      const clearedRevision = sessionStore.getState().revision;
      await queryClient.cancelQueries();
      if (sessionStore.getState().revision === clearedRevision) queryClient.clear();
      if (!token) return;
      // Use the token captured before local clearing. Apps coordinate concurrent auth
      // transitions because backend sign-out can also close a shared staff work shift.
      await requestSignOut(client, token);
    },
  };
}

export type SignOut = ReturnType<typeof createSignOut>;

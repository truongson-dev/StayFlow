import type { SessionStore } from '@repo/entities/session';
import { ApiRequestError, apiErrorCode, type CredentialRecovery } from '@repo/shared/api';

export interface CredentialRecoveryDependencies {
  sessionStore: SessionStore;
  /** The app's own refresh owner: it coalesces concurrent calls and runs the app's transition and cleanup. */
  refresh: () => Promise<unknown>;
}

/**
 * Recovers an authenticated request the server rejected for its access token. The local clock cannot always tell
 * that a token ran out (a device that slept), so the server's verdict is what renews the credentials.
 *
 * Only `AUTHENTICATION_FAILED` qualifies: the backend's access-token filter answers it before any use case runs, so a
 * resend can never repeat work. A 401 a use case answers with its own code (a wrong one-time code) says nothing about
 * the token and is shown as it is. A wrong current password on change-password shares `AUTHENTICATION_FAILED`: it
 * costs one refresh and one resend that is rejected again, and changes nothing on the server.
 */
export function createCredentialRecovery({
  sessionStore,
  refresh,
}: CredentialRecoveryDependencies): CredentialRecovery {
  return {
    // A guest or signed-out store has no human credentials to renew.
    scope() {
      const { session, credentialKind, scopeId } = sessionStore.getState();
      return session && credentialKind === 'human' ? scopeId : null;
    },
    async renew({ headers, error }) {
      if (apiErrorCode(new ApiRequestError(error)) !== 'AUTHENTICATION_FAILED') return false;
      const current = sessionStore.getState().session;
      if (!current) return false;
      // Another rejected request may have renewed the credentials already; then the rejected token is an old one.
      if (headers.get('authorization') === `Bearer ${current.accessToken}`) {
        try {
          await refresh();
        } catch {
          // Offline or a transition in progress leaves the session as it is; a rejected refresh token has
          // already cleared it, which sends the user to the sign-in screen.
          return false;
        }
      }
      return sessionStore.getState().session !== null;
    },
  };
}

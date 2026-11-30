import { guestCredentialSchema, type GuestCredential } from './guest-credential';
import { guestCredentialFromQr } from './guest-qr-credential';
import type { QueryClient } from '@tanstack/react-query';
import type { SessionStore } from '@repo/entities/session';
import { apiErrorCode, type HttpClient } from '@repo/shared/api';
import { verifyGuestIdentity } from '../api/adopt-guest-session-api';

export { guestCredentialSchema } from './guest-credential';
export type { GuestCredential } from './guest-credential';
export class GuestAdoptionSupersededError extends Error {
  constructor() {
    super('Guest adoption superseded');
    this.name = 'GuestAdoptionSupersededError';
  }
}
/**
 * R6-web-22: the stay of this guest credential has ended: the backend verified it and answered
 * `AUTHENTICATION_STAY_ENDED` (checked out, closed or past its check-out). Apps show "stay ended", not "invalid QR".
 * The credential's own expiry is the planned check-out, which a guest still in house outlives (REQ-05), so only the
 * backend tells.
 */
export class GuestStayEndedError extends Error {
  constructor() {
    super('Guest credential expired');
    this.name = 'GuestStayEndedError';
  }
}
/** App MUST provide a separate store, HTTP client and QueryClient from its staff runtime. */
export function createAdoptGuestSession({
  client,
  sessionStore,
  queryClient,
}: {
  client: HttpClient;
  sessionStore: SessionStore;
  queryClient: QueryClient;
}) {
  let generation = 0;
  function requireGuestRuntime() {
    if (sessionStore.getState().credentialKind === 'human')
      throw new Error('Guest credentials require an isolated runtime');
  }
  async function adoptCandidate(resolve: () => GuestCredential | Promise<GuestCredential>) {
    requireGuestRuntime();
    const current = ++generation;
    const revision = sessionStore.getState().revision;
    const candidate = resolve();
    const credential = guestCredentialSchema.parse(candidate instanceof Promise ? await candidate : candidate);
    if (current !== generation || sessionStore.getState().revision !== revision)
      throw new GuestAdoptionSupersededError();
    const identity = await verifyGuestIdentity(client, credential.accessToken).catch((cause: unknown) => {
      throw apiErrorCode(cause) === 'AUTHENTICATION_STAY_ENDED' ? new GuestStayEndedError() : cause;
    });
    if (current !== generation || sessionStore.getState().revision !== revision)
      throw new GuestAdoptionSupersededError();
    if (
      identity.type !== 'GUEST' ||
      !identity.accommodationId ||
      identity.id !== credential.reservationId ||
      (credential.accommodationId !== undefined && identity.accommodationId !== credential.accommodationId)
    ) {
      throw new Error('Guest identity does not match the expected reservation and accommodation');
    }
    await queryClient.cancelQueries();
    if (current !== generation || sessionStore.getState().revision !== revision)
      throw new GuestAdoptionSupersededError();
    queryClient.clear();
    sessionStore.getState().establish(
      {
        status: 'AUTHENTICATED',
        accessToken: credential.accessToken,
        expiresAt: credential.expiresAt,
        refreshToken: null,
        tokenType: 'Bearer',
      },
      'guest',
    );
    return identity;
  }
  return {
    adopt: (input: GuestCredential) => adoptCandidate(() => input),
    adoptQr: (input: string) => adoptCandidate(() => guestCredentialFromQr(input)),
    async leave() {
      requireGuestRuntime();
      generation++;
      sessionStore.getState().clear();
      const revision = sessionStore.getState().revision;
      await queryClient.cancelQueries();
      if (sessionStore.getState().revision === revision) queryClient.clear();
    },
  };
}
export type AdoptGuestSession = ReturnType<typeof createAdoptGuestSession>;

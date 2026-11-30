import { z } from 'zod';
import type { QueryClient } from '@tanstack/react-query';
import { createGuestDeviceSessionApi, type GuestDeviceSessionStore, type Identity } from '@repo/entities/session';
import { createGuestDeviceSessionCommands } from '../api/guest-device-session-commands';
import { ApiRequestError, apiErrorCode, unwrapApiResult, type HttpClient } from '@repo/shared/api';

const candidateSchema = z.object({
  accessToken: z.string().trim().min(1),
  reservationId: z.string().trim().min(1),
  accommodationId: z.string().trim().min(1).optional(),
});

export type GuestDeviceCandidate = z.infer<typeof candidateSchema>;

export class GuestDeviceAdoptionSupersededError extends Error {
  constructor() {
    super('Guest device session operation superseded');
    this.name = 'GuestDeviceAdoptionSupersededError';
  }
}

export class GuestDeviceStayEndedError extends Error {
  constructor() {
    super('Guest device stay ended');
    this.name = 'GuestDeviceStayEndedError';
  }
}

/** A cookie response may have taken effect although its body could not be verified. */
export class GuestDeviceSessionUncertainError extends Error {
  constructor(override readonly cause: unknown) {
    super('Guest device session needs verified restoration');
    this.name = 'GuestDeviceSessionUncertainError';
  }
}

/** The app supplies a shared queue so cookie responses settle across mounted runtimes. */
export function createGuestDeviceSession({
  client,
  sessionStore,
  queryClient,
  coordinate,
}: {
  client: HttpClient;
  sessionStore: GuestDeviceSessionStore;
  queryClient: QueryClient;
  coordinate: <T>(run: () => Promise<T>) => Promise<T>;
}) {
  const reads = createGuestDeviceSessionApi(client);
  const commands = createGuestDeviceSessionCommands(client);
  let generation = 0;
  let disposed = false;
  let restoreFlight: { generation: number; promise: Promise<Identity | null> } | null = null;
  let adoptFlight: { generation: number; promise: Promise<Identity> } | null = null;
  let leaveFlight: { generation: number; promise: Promise<void> } | null = null;

  function check(current: number, revision: number) {
    if (disposed || current !== generation || revision !== sessionStore.getState().revision)
      throw new GuestDeviceAdoptionSupersededError();
  }

  function start() {
    if (disposed) throw new GuestDeviceAdoptionSupersededError();
    return { current: ++generation, revision: sessionStore.getState().revision };
  }

  async function clearVerified(current: number, revision: number, reason?: 'stay-ended') {
    await queryClient.cancelQueries();
    check(current, revision);
    queryClient.clear();
    sessionStore.getState().clear(reason);
  }

  function requireGuest(identity: Identity) {
    if (identity.type !== 'GUEST' || !identity.id.trim() || !identity.accommodationId?.trim())
      throw new Error('Guest identity requires a reservation and accommodation');
  }

  function mapFailure(cause: unknown) {
    return apiErrorCode(cause) === 'AUTHENTICATION_STAY_ENDED' ? new GuestDeviceStayEndedError() : cause;
  }

  function resetLocal() {
    generation++;
    sessionStore.getState().clear();
    const revision = sessionStore.getState().revision;
    // Cancellation starts synchronously; completion must not erase a newer verified scope.
    void queryClient.cancelQueries().then(() => {
      if (sessionStore.getState().revision === revision) queryClient.clear();
    });
  }

  return {
    adopt(input: GuestDeviceCandidate): Promise<Identity> {
      let credential: GuestDeviceCandidate;
      let operation: ReturnType<typeof start>;
      try {
        credential = candidateSchema.parse(input);
        operation = start();
      } catch (cause: unknown) {
        return Promise.reject(cause);
      }
      const { current, revision } = operation;
      const promise = coordinate(async () => {
        check(current, revision);
        // Lifecycle disposal does not abort HTTP; the app transport bounds failures and the queue waits for settlement.
        const result = await commands.exchange(credential.accessToken);
        check(current, revision);
        if (!result.ok && (result.error.kind !== 'http' || result.error.status >= 500)) {
          await clearVerified(current, revision);
          sessionStore.setState({ restoreStatus: 'failed', restoreError: result.error });
          throw new GuestDeviceSessionUncertainError(result.error);
        }
        const identity = unwrapApiResult(result);
        try {
          requireGuest(identity);
          if (
            identity.id !== credential.reservationId ||
            (credential.accommodationId !== undefined && identity.accommodationId !== credential.accommodationId)
          )
            throw new Error('Guest identity does not match the expected reservation and accommodation');
        } catch (cause: unknown) {
          // A successful exchange changed the device cookie; the old UI scope is no longer trustworthy.
          await clearVerified(current, revision);
          throw cause;
        }
        await queryClient.cancelQueries();
        check(current, revision);
        queryClient.clear();
        sessionStore.getState().establish(identity);
        return identity;
      }).catch((cause: unknown) => {
        if (!disposed && current === generation && revision === sessionStore.getState().revision) {
          sessionStore.setState({
            restoreStatus: sessionStore.getState().session ? 'ready' : 'idle',
            restoreError: null,
          });
        }
        throw mapFailure(cause);
      });
      adoptFlight = { generation: current, promise };
      void promise.then(
        () => {
          if (adoptFlight?.promise === promise) adoptFlight = null;
        },
        () => {
          if (adoptFlight?.promise === promise) adoptFlight = null;
        },
      );
      return promise;
    },
    restore(): Promise<Identity | null> {
      if (disposed) return Promise.reject(new GuestDeviceAdoptionSupersededError());
      // Background focus checks must not supersede an explicit QR change or logout.
      if (adoptFlight?.generation === generation) return adoptFlight.promise;
      if (leaveFlight?.generation === generation) return leaveFlight.promise.then(() => null);
      if (restoreFlight?.generation === generation) return restoreFlight.promise;
      const { current, revision } = start();
      sessionStore.getState().beginRestore();
      const promise = coordinate(async () => {
        check(current, revision);
        const result = await reads.restore();
        check(current, revision);
        try {
          const identity = unwrapApiResult(result);
          requireGuest(identity);
          const previous = sessionStore.getState().session?.identity;
          if (previous && (previous.id !== identity.id || previous.accommodationId !== identity.accommodationId)) {
            // Another same-origin tab changed the device cookie. Never silently act as that stay.
            await clearVerified(current, revision);
            sessionStore.setState({ restoreStatus: 'ready' });
            return null;
          }
          if (previous?.id !== identity.id || previous.accommodationId !== identity.accommodationId) {
            await queryClient.cancelQueries();
            check(current, revision);
            queryClient.clear();
          }
          sessionStore.getState().establish(identity);
          return identity;
        } catch (cause: unknown) {
          check(current, revision);
          const ended = apiErrorCode(cause) === 'AUTHENTICATION_STAY_ENDED';
          if (
            ended ||
            (cause instanceof ApiRequestError && cause.error.kind === 'http' && cause.error.status === 401)
          ) {
            await clearVerified(current, revision, ended ? 'stay-ended' : undefined);
            sessionStore.setState({ restoreStatus: 'ready' });
            if (ended) throw new GuestDeviceStayEndedError();
            return null;
          }
          sessionStore.getState().failRestore(cause);
          throw cause;
        }
      });
      restoreFlight = { generation: current, promise };
      void promise.then(
        () => {
          if (restoreFlight?.promise === promise) restoreFlight = null;
        },
        () => {
          if (restoreFlight?.promise === promise) restoreFlight = null;
        },
      );
      return promise;
    },
    leave(): Promise<void> {
      if (disposed) return Promise.reject(new GuestDeviceAdoptionSupersededError());
      if (leaveFlight?.generation === generation) return leaveFlight.promise;
      const { current, revision } = start();
      const promise = coordinate(async () => {
        check(current, revision);
        const result = await commands.revoke();
        check(current, revision);
        unwrapApiResult(result);
        await clearVerified(current, revision);
      });
      leaveFlight = { generation: current, promise };
      void promise.then(
        () => {
          if (leaveFlight?.promise === promise) leaveFlight = null;
        },
        () => {
          if (leaveFlight?.promise === promise) leaveFlight = null;
        },
      );
      return promise;
    },
    reset: resetLocal,
    supersede() {
      generation++;
      sessionStore.setState({ restoreStatus: sessionStore.getState().session ? 'ready' : 'idle', restoreError: null });
    },
    dispose() {
      disposed = true;
      resetLocal();
    },
  };
}

export type GuestDeviceSession = ReturnType<typeof createGuestDeviceSession>;

import { createStore } from 'zustand/vanilla';
import type { SessionStore } from '@repo/entities/session';
import type { HttpClient } from '@repo/shared/api';
import { createRecoverPasswordApi } from '../api/recover-password-api';
import {
  requestPasswordResetSchema,
  resetPasswordSchema,
  type RequestPasswordResetInput,
  type ResetPasswordInput,
} from './recover-password.schema';

export interface RecoverPasswordState {
  status: 'idle' | 'requesting' | 'code-required' | 'resetting' | 'complete';
  challengeId: string | null;
}
export class RecoverySupersededError extends Error {
  constructor() {
    super('Password recovery superseded');
    this.name = 'RecoverySupersededError';
  }
}
/** Stores a pending challenge only. A 202 never establishes that an account exists. */
export function createRecoverPassword({ client, sessionStore }: { client: HttpClient; sessionStore: SessionStore }) {
  const api = createRecoverPasswordApi(client);
  const store = createStore<RecoverPasswordState>()(() => ({ status: 'idle', challengeId: null }));
  let generation = 0;
  let challengeRevision: number | null = null;
  let observedRevision = sessionStore.getState().revision;
  let unsubscribe: (() => void) | undefined;
  function reset() {
    generation++;
    challengeRevision = null;
    store.setState({ status: 'idle', challengeId: null });
  }
  function connect() {
    if (unsubscribe) return;
    if (observedRevision !== sessionStore.getState().revision) reset();
    observedRevision = sessionStore.getState().revision;
    unsubscribe = sessionStore.subscribe((state) => {
      if (observedRevision !== state.revision) {
        observedRevision = state.revision;
        reset();
      }
    });
  }
  function dispose() {
    unsubscribe?.();
    unsubscribe = undefined;
  }
  function assertCurrent(current: number, revision: number) {
    if (generation !== current || sessionStore.getState().revision !== revision) throw new RecoverySupersededError();
  }
  connect();
  return {
    store,
    reset,
    connect,
    dispose,
    async requestReset(input: RequestPasswordResetInput) {
      const parsed = requestPasswordResetSchema.parse(input);
      const current = ++generation;
      const revision = sessionStore.getState().revision;
      store.setState({ status: 'requesting', challengeId: null });
      try {
        const response = await api.requestReset(parsed);
        assertCurrent(current, revision);
        challengeRevision = revision;
        store.setState({ status: 'code-required', challengeId: response.challengeId });
        return response;
      } catch (error: unknown) {
        assertCurrent(current, revision);
        reset();
        throw error;
      }
    },
    async resetPassword(input: ResetPasswordInput) {
      const parsed = resetPasswordSchema.parse(input);
      const { challengeId, status } = store.getState();
      if (!challengeId || challengeRevision === null || status !== 'code-required')
        throw new Error('No pending password recovery');
      const current = generation;
      const revision = challengeRevision;
      assertCurrent(current, revision);
      store.setState({ status: 'resetting' });
      try {
        await api.resetPassword(challengeId, parsed);
        assertCurrent(current, revision);
        generation++;
        challengeRevision = null;
        store.setState({ status: 'complete', challengeId: null });
      } catch (error: unknown) {
        assertCurrent(current, revision);
        store.setState({ status: 'code-required' });
        throw error;
      }
    },
  };
}
export type RecoverPassword = ReturnType<typeof createRecoverPassword>;

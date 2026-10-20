import { createStore } from 'zustand/vanilla';
import { identitySchema } from './session.schema';
import type { Identity } from './types';

export interface GuestDeviceSessionState {
  /** Identity is the only application-visible session data; no bearer or cookie is stored. */
  session: { identity: Identity } | null;
  revision: number;
  scopeId: number;
  restoreStatus: 'idle' | 'pending' | 'ready' | 'failed';
  restoreError: unknown;
  endReason: 'stay-ended' | null;
  establish: (identity: Identity) => void;
  clear: (reason?: 'stay-ended') => void;
  beginRestore: () => void;
  failRestore: (error: unknown) => void;
}

export function createGuestDeviceSessionStore() {
  return createStore<GuestDeviceSessionState>()((set) => ({
    session: null,
    revision: 0,
    scopeId: 0,
    restoreStatus: 'idle',
    restoreError: null,
    endReason: null,
    establish: (candidate) => {
      const identity = identitySchema.parse(candidate);
      if (identity.type !== 'GUEST' || !identity.id.trim() || !identity.accommodationId?.trim())
        throw new Error('Guest device session requires a guest reservation and accommodation');
      set((state) => ({
        session: { identity },
        revision: state.revision + 1,
        scopeId:
          state.scopeId +
          (state.session?.identity.id === identity.id &&
          state.session.identity.accommodationId === identity.accommodationId
            ? 0
            : 1),
        restoreStatus: 'ready',
        restoreError: null,
        endReason: null,
      }));
    },
    clear: (reason) =>
      set((state) => ({
        session: null,
        revision: state.revision + 1,
        scopeId: state.scopeId + 1,
        restoreStatus: 'idle',
        restoreError: null,
        endReason: reason ?? null,
      })),
    beginRestore: () => set({ restoreStatus: 'pending', restoreError: null }),
    failRestore: (restoreError) => set({ restoreStatus: 'failed', restoreError }),
  }));
}

export type GuestDeviceSessionStore = ReturnType<typeof createGuestDeviceSessionStore>;

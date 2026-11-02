import type { CoordinatedStoragePort } from '@repo/shared/platform';

import { createCheckinStorageLock } from './storage-lock';

/**
 * localStorage behind the shared port. Only the pre-check-in group token goes here (see the PWA README); a blocked or
 * private-mode storage degrades to "not remembered" instead of failing the declaration.
 */
export const browserStorage: CoordinatedStoragePort = {
  exclusive: createCheckinStorageLock().exclusive,
  async get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* The token then lives for this page only. */
    }
  },
  async remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* Nothing was stored. */
    }
  },
};

/** Manual deletion must surface storage refusal rather than claim that a saved capability was erased. */
export const checkinRemovalStorage: CoordinatedStoragePort = {
  ...browserStorage,
  get: async (key) => localStorage.getItem(key),
  remove: async (key) => {
    localStorage.removeItem(key);
  },
};

/** Same-origin tabs receive browser storage changes; no credential is sent to a server or channel. */
export function subscribeBrowserStorageKey(
  key: string,
  onChange: (previous: string | null, next: string | null) => void,
): () => void {
  const change = (event: StorageEvent) => {
    if (event.key === key) onChange(event.oldValue, event.newValue);
  };
  window.addEventListener('storage', change);
  return () => window.removeEventListener('storage', change);
}

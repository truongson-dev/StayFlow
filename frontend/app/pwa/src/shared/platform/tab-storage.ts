import type { StoragePort } from '@repo/shared/platform';

/**
 * `sessionStorage` behind the shared port: what it holds belongs to this tab and goes with it. A write or removal the
 * browser did not keep is an error, never a silent success.
 */
export function createTabStorage(subject: string): StoragePort {
  return {
    async get(key) {
      return sessionStorage.getItem(key);
    },
    async set(key, value) {
      sessionStorage.setItem(key, value);
      if (sessionStorage.getItem(key) !== value) throw new Error(`${subject} storage write failed`);
    },
    async remove(key) {
      sessionStorage.removeItem(key);
      if (sessionStorage.getItem(key) !== null) throw new Error(`${subject} storage removal failed`);
    },
  };
}

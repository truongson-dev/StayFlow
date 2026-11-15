import { browser } from 'wxt/browser';
import type { CoordinatedStoragePort, StoragePort } from '@repo/shared/platform';

/** Local to this Chrome profile; never synced or exposed to content scripts. */
export function createBrowserSessionStorage(): CoordinatedStoragePort {
  let access: Promise<void> | null = null;
  const prepare = () =>
    (access ??= browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch((error) => {
      access = null;
      throw error;
    }));
  return {
    async get(key) {
      await prepare();
      const data = await browser.storage.local.get(key);
      return typeof data[key] === 'string' ? data[key] : null;
    },
    async set(key, value) {
      await prepare();
      await browser.storage.local.set({ [key]: value });
    },
    async remove(key) {
      await prepare();
      await browser.storage.local.remove(key);
    },
    exclusive: async (key, operation) => await navigator.locks.request(key, operation),
    subscribe(key, listener) {
      const changed = (changes: Record<string, unknown>, area: string) => {
        if (area === 'local' && key in changes) listener();
      };
      browser.storage.onChanged.addListener(changed);
      return () => browser.storage.onChanged.removeListener(changed);
    },
  };
}

/** Ephemeral Chrome-session storage; independent of durable sign-in storage. */
export function createBrowserTransientStorage(): StoragePort {
  return {
    async get(key) {
      const data = await browser.storage.session.get(key);
      return typeof data[key] === 'string' ? data[key] : null;
    },
    async set(key, value) {
      await browser.storage.session.set({ [key]: value });
    },
    async remove(key) {
      await browser.storage.session.remove(key);
    },
  };
}

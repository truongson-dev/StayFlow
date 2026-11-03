import type { CoordinatedStoragePort } from '@repo/shared/platform';

type Lease = { owner: string; expires: number };
const lifetime = 60_000;

/** IndexedDB leases also work on the HTTP Tailnet origin, where Web Locks is unavailable. */
export function createConsoleStorage(): CoordinatedStoragePort {
  let database: Promise<IDBDatabase> | undefined;
  function open() {
    return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('di-console-session-coordination', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('locks');
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => {
        database = undefined;
        reject(request.error);
      };
    }));
  }
  async function updateLease(key: string, change: (lease: Lease | undefined) => Lease | null | undefined) {
    const db = await open();
    return new Promise<boolean>((resolve, reject) => {
      const transaction = db.transaction('locks', 'readwrite');
      const store = transaction.objectStore('locks');
      const read = store.get(key);
      let changed = false;
      read.onsuccess = () => {
        const next = change(read.result as Lease | undefined);
        if (next === undefined) return;
        changed = true;
        if (next === null) store.delete(key);
        else store.put(next, key);
      };
      transaction.oncomplete = () => resolve(changed);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error('Session storage unavailable'));
    });
  }
  return {
    async get(key) {
      return localStorage.getItem(key);
    },
    async set(key, value) {
      localStorage.setItem(key, value);
    },
    async remove(key) {
      localStorage.removeItem(key);
    },
    subscribe(key, listener) {
      const onChange = (event: StorageEvent) => {
        if (event.storageArea === localStorage && (event.key === key || event.key === null)) listener();
      };
      window.addEventListener('storage', onChange);
      return () => window.removeEventListener('storage', onChange);
    },
    async exclusive(key, operation) {
      // Prefer the platform lock on HTTPS; leases provide the same serialization on the deployed HTTP origin.
      if (navigator.locks) return navigator.locks.request(key, operation);
      const owner = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      const deadline = Date.now() + 25_000;
      while (
        !(await updateLease(key, (lease) =>
          !lease || lease.expires <= Date.now() ? { owner, expires: Date.now() + lifetime } : undefined,
        ))
      ) {
        if (Date.now() >= deadline) throw new Error('Another window is updating the session. Retry shortly.');
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      let lost = false;
      const renewal = setInterval(() => {
        void updateLease(key, (lease) =>
          lease?.owner === owner ? { owner, expires: Date.now() + lifetime } : undefined,
        ).then(
          (renewed) => {
            if (!renewed) lost = true;
          },
          () => {
            lost = true;
          },
        );
      }, 10_000);
      try {
        const result = await operation();
        if (lost) throw new Error('Session coordination interrupted. Retry shortly.');
        return result;
      } finally {
        clearInterval(renewal);
        await updateLease(key, (lease) => (lease?.owner === owner ? null : undefined));
      }
    },
  };
}

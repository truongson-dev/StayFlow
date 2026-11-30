import { z } from 'zod';
import type { StoragePort, CoordinatedStoragePort } from '@repo/shared/platform';

/**
 * The group token is the only thing kept on the device. The backend returns it once, and a declaration lives for
 * days (arrival up to `unusedDeclarationDays` ahead), so it must
 * outlive the tab. It is a revocable capability, not personal data: names and documents are read back from
 * `GET /me` into memory only. The record carries the group's expiry so a stale token is dropped without a request.
 */
const recordSchema = z.object({
  token: z.string().min(1).max(128),
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
});

const storageKey = (accommodationId: string) => `stayflow-guest:checkin-group:${accommodationId}`;

const storageQueues = new WeakMap<StoragePort, Promise<unknown>>();

export function createCheckinGroupTokenStore(storage: StoragePort, now: () => number = Date.now) {
  function ordered<T>(accommodationId: string, operation: () => Promise<T>): Promise<T> {
    const queue = storageQueues.get(storage) ?? Promise.resolve();
    const result = queue.then(() =>
      'exclusive' in storage
        ? (storage as CoordinatedStoragePort).exclusive(storageKey(accommodationId), operation)
        : operation(),
    );
    storageQueues.set(
      storage,
      result.catch(() => undefined),
    );
    return result;
  }
  async function record(accommodationId: string) {
    try {
      const raw = await storage.get(storageKey(accommodationId));
      if (raw === null) return null;
      const result = recordSchema.safeParse(JSON.parse(raw));
      return result.success ? result.data : null;
    } catch {
      return null;
    }
  }
  return {
    recall(accommodationId: string): Promise<string | null> {
      return ordered(accommodationId, async () => {
        const parsed = await record(accommodationId);
        if (!parsed || (parsed.expiresAt !== null && Date.parse(parsed.expiresAt) <= now())) {
          await storage.remove(storageKey(accommodationId)).catch(() => undefined);
          return null;
        }
        return parsed.token;
      }).catch(() => null);
    },
    remember(accommodationId: string, token: string, expiresAt: string | null = null) {
      return ordered(accommodationId, () =>
        storage.set(storageKey(accommodationId), JSON.stringify(recordSchema.parse({ token, expiresAt }))),
      );
    },
    updateExpiry(accommodationId: string, token: string, expiresAt: string) {
      return ordered(accommodationId, async () => {
        const current = await record(accommodationId);
        // An older open tab must not select its group again by refreshing its expiry.
        if (!current || current.token !== token) return;
        await storage.set(storageKey(accommodationId), JSON.stringify(recordSchema.parse({ token, expiresAt })));
      });
    },
    watchRemoval(
      accommodationId: string,
      token: string,
      subscribe: (key: string, onChange: (previous: string | null, next: string | null) => void) => () => void,
      onRemoved: () => void,
    ) {
      return subscribe(storageKey(accommodationId), (previous, next) => {
        if (next !== null || previous === null) return;
        let value: unknown;
        try {
          value = JSON.parse(previous);
        } catch {
          return;
        }
        const record = recordSchema.safeParse(value);
        if (record.success && record.data.token === token) onRemoved();
      });
    },
    forget(accommodationId: string, expectedToken?: string) {
      return ordered(accommodationId, async () => {
        const key = storageKey(accommodationId);
        if (expectedToken !== undefined) {
          // Do not erase a newer declaration selected by another tab. Read errors remain errors for strict removal.
          const raw = await storage.get(key);
          if (raw !== null) {
            let value: unknown;
            try {
              value = JSON.parse(raw);
            } catch {
              value = null;
            }
            const current = recordSchema.safeParse(value);
            if (current.success && current.data.token !== expectedToken) return;
          }
        }
        await storage.remove(key);
        if (expectedToken !== undefined) {
          const remaining = await storage.get(key);
          if (remaining !== null) {
            let value: unknown;
            try {
              value = JSON.parse(remaining);
            } catch {
              value = null;
            }
            const record = recordSchema.safeParse(value);
            if (!record.success || record.data.token === expectedToken)
              throw new Error('Check-in group credential was not removed');
          }
        }
      });
    },
  };
}
export type CheckinGroupTokenStore = ReturnType<typeof createCheckinGroupTokenStore>;

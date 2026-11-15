import * as SecureStore from 'expo-secure-store';
import type { StoragePort, CoordinatedStoragePort } from '@repo/shared/platform';

/** Encrypted Android storage. Callers own the saved data and lifecycle. */
export function createSecureStorage(): StoragePort {
  return {
    get: (key) => SecureStore.getItemAsync(key),
    set: (key, value) => SecureStore.setItemAsync(key, value),
    remove: (key) => SecureStore.deleteItemAsync(key),
  };
}

const locks = new Map<string, Promise<unknown>>();

/** One native process coordinates session reads and rotating credential writes. */
export function createNativeSessionStorage(): CoordinatedStoragePort {
  return {
    ...createSecureStorage(),
    exclusive<T>(key: string, operation: () => Promise<T>): Promise<T> {
      const pending = (locks.get(key) ?? Promise.resolve()).catch(() => undefined).then(operation);
      locks.set(key, pending);
      void pending.then(
        () => {
          if (locks.get(key) === pending) locks.delete(key);
        },
        () => {
          if (locks.get(key) === pending) locks.delete(key);
        },
      );
      return pending;
    },
  };
}

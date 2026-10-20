import type { OnboardingPlatform } from '@repo/entities/session';
import type { StoragePort } from '@repo/shared/platform';

export type OnboardingProgress = { storage: StoragePort; key: string };
export type SavedOnboardingProgress = { version: 1; stepId: string | null; replaying: boolean };

/** Stable account IDs only; fixed-width UTF-16 encoding also preserves non-BMP characters without collisions. */
export function onboardingProgressKey(
  environment: string,
  platform: OnboardingPlatform,
  account: { type: string; id: string; accommodationId?: string | null },
) {
  const fields = JSON.stringify([environment, platform, account.type, account.id, account.accommodationId ?? null]);
  return `stayflow.onboarding.v1.${fields
    .split('')
    .map((character) => character.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('')}`;
}

const pending = new WeakMap<StoragePort, Map<string, Promise<void>>>();

/** Keep writes and restores ordered across a remount sharing the same account storage. */
function serialize<T>(progress: OnboardingProgress, operation: () => Promise<T>, fallback: T): Promise<T> {
  let keys = pending.get(progress.storage);
  if (!keys) {
    keys = new Map();
    pending.set(progress.storage, keys);
  }
  const queue = keys;
  const result = (queue.get(progress.key) ?? Promise.resolve()).then(operation).catch(() => fallback);
  const settled = result.then(() => undefined);
  queue.set(progress.key, settled);
  void settled.then(() => {
    if (queue.get(progress.key) === settled) queue.delete(progress.key);
  });
  return result;
}

export function readOnboardingProgress(progress: OnboardingProgress, stepIds?: readonly string[]) {
  return serialize(
    progress,
    async () => {
      const raw = await progress.storage.get(progress.key);
      if (raw === null) return null;
      let value: unknown;
      try {
        value = JSON.parse(raw);
      } catch {
        value = null;
      }
      if (value && typeof value === 'object') {
        const record = value as Partial<SavedOnboardingProgress>;
        if (
          record.version === 1 &&
          typeof record.replaying === 'boolean' &&
          (record.stepId === null ||
            (typeof record.stepId === 'string' && record.stepId.length > 0 && stepIds?.includes(record.stepId)))
        ) {
          return record as SavedOnboardingProgress;
        }
      }
      await progress.storage.remove(progress.key);
      return null;
    },
    null as SavedOnboardingProgress | null,
  );
}

export function writeOnboardingProgress(progress: OnboardingProgress, record: SavedOnboardingProgress) {
  return serialize(progress, () => progress.storage.set(progress.key, JSON.stringify(record)), undefined);
}

export function clearOnboardingProgress(progress: OnboardingProgress) {
  return serialize(progress, () => progress.storage.remove(progress.key), undefined);
}

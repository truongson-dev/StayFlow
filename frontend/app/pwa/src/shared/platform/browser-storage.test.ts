import { afterEach, expect, it, vi } from 'vitest';
import { browserStorage, checkinRemovalStorage } from './browser-storage';
afterEach(() => vi.unstubAllGlobals());
it('preserves normal best-effort persistence but surfaces blocked reads/removal for explicit deletion', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('Storage blocked');
    },
    removeItem: () => {
      throw new Error('Storage blocked');
    },
  });
  await expect(browserStorage.get('key')).resolves.toBeNull();
  await expect(browserStorage.remove('key')).resolves.toBeUndefined();
  await expect(checkinRemovalStorage.get('key')).rejects.toThrow('Storage blocked');
  await expect(checkinRemovalStorage.remove('key')).rejects.toThrow('Storage blocked');
});

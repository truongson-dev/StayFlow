import { afterEach, expect, it, vi } from 'vitest';
import { guestStepStorage } from './step-storage';
import { createTabStorage } from './tab-storage';

afterEach(() => vi.unstubAllGlobals());
it('keeps what it is given in session storage and names the subject when the browser keeps nothing', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  await guestStepStorage.set('journal', '{}');
  expect(await guestStepStorage.get('journal')).toBe('{}');
  await guestStepStorage.remove('journal');
  expect(await guestStepStorage.get('journal')).toBeNull();
  vi.stubGlobal('sessionStorage', { setItem: vi.fn(), getItem: () => null });
  await expect(createTabStorage('Probe').set('k', 'v')).rejects.toThrow('Probe storage write failed');
  vi.stubGlobal('sessionStorage', { removeItem: vi.fn(), getItem: () => 'v' });
  await expect(createTabStorage('Probe').remove('k')).rejects.toThrow('Probe storage removal failed');
});

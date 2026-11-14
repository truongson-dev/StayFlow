import { afterEach, expect, it, vi } from 'vitest';
import { getAppearanceTheme, setAppearanceTheme, subscribeAppearanceTheme } from './appearance';
afterEach(() => vi.unstubAllGlobals());
it('falls back to light when device storage is unavailable or invalid', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('Unavailable');
    },
  });
  expect(getAppearanceTheme()).toBe('light');
  vi.stubGlobal('localStorage', { getItem: () => 'unsupported' });
  expect(getAppearanceTheme()).toBe('light');
});
it('notifies the active view only after a preference is stored, and cleans up listeners', () => {
  let stored = 'light';
  const target = new EventTarget();
  vi.stubGlobal('window', target);
  vi.stubGlobal('localStorage', {
    getItem: () => stored,
    setItem: (_key: string, value: string) => {
      stored = value;
    },
  });
  const observed: string[] = [];
  const unsubscribe = subscribeAppearanceTheme(() => observed.push(getAppearanceTheme()));
  setAppearanceTheme('dark');
  expect(observed).toEqual(['dark']);
  unsubscribe();
  setAppearanceTheme('light');
  expect(observed).toEqual(['dark']);
});
it('does not announce a successful save when device storage rejects it', () => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', {
    getItem: () => 'light',
    setItem: () => {
      throw new Error('Unavailable');
    },
  });
  const listener = vi.fn();
  const unsubscribe = subscribeAppearanceTheme(listener);
  expect(() => setAppearanceTheme('dark')).toThrow('Unavailable');
  expect(listener).not.toHaveBeenCalled();
  expect(getAppearanceTheme()).toBe('light');
  unsubscribe();
});

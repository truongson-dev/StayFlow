import { afterEach, describe, expect, it, vi } from 'vitest';
import { getGuestTheme, getServerGuestTheme, setGuestTheme, subscribeGuestTheme } from './theme';

function browser(prefersDark: boolean, saved: string | null = null, blocked = false) {
  const store = new Map(saved ? [['stayflow-guest:theme', saved]] : []);
  const scheme = { matches: prefersDark, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('matchMedia', () => scheme);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => {
      if (blocked) throw new Error('SecurityError');
      return store.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (blocked) throw new Error('SecurityError');
      store.set(key, value);
    },
  });
  return scheme;
}

afterEach(() => vi.unstubAllGlobals());

describe('guest theme', () => {
  it('renders light on the server', () => {
    expect(getServerGuestTheme()).toBe('light');
  });

  it('follows the phone colour scheme until the guest chooses one', () => {
    browser(true);
    expect(getGuestTheme()).toBe('dark');
    browser(false);
    expect(getGuestTheme()).toBe('light');
    browser(true, 'light');
    expect(getGuestTheme()).toBe('light');
    browser(false, 'unknown');
    expect(getGuestTheme()).toBe('light');
  });

  it('saves a choice, notifies subscribers and listens to the phone scheme', () => {
    const scheme = browser(false);
    const listener = vi.fn();
    const stop = subscribeGuestTheme(listener);
    expect(scheme.addEventListener).toHaveBeenCalledWith('change', listener);
    setGuestTheme('dark');
    expect(listener).toHaveBeenCalledOnce();
    expect(getGuestTheme()).toBe('dark');
    expect(localStorage.getItem('stayflow-guest:theme')).toBe('dark');
    stop();
    expect(scheme.removeEventListener).toHaveBeenCalledWith('change', listener);
  });

  it('keeps a choice for the page when storage is blocked', () => {
    browser(true, null, true);
    expect(() => setGuestTheme('light')).not.toThrow();
    expect(getGuestTheme()).toBe('light');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { getGuestLanguage, getServerGuestLanguage, setGuestLanguage, subscribeGuestLanguage } from './language';

function browser(language: string, saved: string | null = null) {
  const store = new Map(saved ? [['stayflow-guest:language', saved]] : []);
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('navigator', { language });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('guest language', () => {
  it('renders Vietnamese on the server', () => {
    expect(getServerGuestLanguage()).toBe('vi');
  });

  it('follows the phone language until the guest chooses one', () => {
    browser('ko-KR');
    expect(getGuestLanguage()).toBe('ko');
    browser('en-US');
    expect(getGuestLanguage()).toBe('en');
    browser('fr-FR');
    expect(getGuestLanguage()).toBe('vi');
    browser('en-US', 'ko');
    expect(getGuestLanguage()).toBe('ko');
  });

  it('saves a choice and notifies subscribers', () => {
    browser('en-US');
    const listener = vi.fn();
    const stop = subscribeGuestLanguage(listener);
    setGuestLanguage('ko');
    expect(listener).toHaveBeenCalledOnce();
    expect(getGuestLanguage()).toBe('ko');
    expect(localStorage.getItem('stayflow-guest:language')).toBe('ko');
    stop();
  });
});

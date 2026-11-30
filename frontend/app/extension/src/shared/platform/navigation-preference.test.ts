import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('Extension navigation preference', () => {
  let stored: string | null;
  let narrow: boolean;
  let storageChanged: (event: { key: string | null }) => void;
  const media = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    get matches() {
      return narrow;
    },
  };

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    stored = null;
    narrow = true;
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => stored,
        setItem: (_key: string, value: string) => {
          stored = value;
        },
      },
      matchMedia: () => media,
      addEventListener: (_type: string, listener: typeof storageChanged) => {
        storageChanged = listener;
      },
      removeEventListener: vi.fn(),
    });
  });

  it('adapts to panel width until a manual choice is made, then remembers that choice', async () => {
    const navigation = await import('./navigation-preference');
    expect(navigation.getNavigationWidth()).toBe(56);
    narrow = false;
    expect(navigation.getNavigationWidth()).toBe(88);
    navigation.setNavigationWidth(56);
    expect(navigation.getNavigationWidth()).toBe(56);
    vi.resetModules();
    expect((await import('./navigation-preference')).getNavigationWidth()).toBe(56);
  });

  it('propagates other windows and storage clearing, and removes listeners on unmount', async () => {
    const navigation = await import('./navigation-preference');
    const notify = vi.fn();
    const unsubscribe = navigation.subscribeNavigationWidth(notify);
    navigation.setNavigationWidth(88);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(navigation.getNavigationWidth()).toBe(88);
    stored = '56';
    storageChanged({ key: 'unrelated' });
    expect(navigation.getNavigationWidth()).toBe(88);
    storageChanged({ key: 'stayflow:extension-navigation-width' });
    expect(navigation.getNavigationWidth()).toBe(56);
    stored = null;
    narrow = false;
    storageChanged({ key: null });
    expect(navigation.getNavigationWidth()).toBe(88);
    unsubscribe();
    expect(media.removeEventListener).toHaveBeenCalledWith('change', notify);
    navigation.setNavigationWidth(56);
    expect(notify).toHaveBeenCalledTimes(3);
  });

  it('rejects invalid stored values and clamps manual widths at both ends', async () => {
    stored = 'not-a-number';
    const navigation = await import('./navigation-preference');
    expect(navigation.getNavigationWidth()).toBe(56);
    navigation.setNavigationWidth(-100);
    expect(navigation.getNavigationWidth()).toBe(56);
    navigation.setNavigationWidth(1000);
    expect(navigation.getNavigationWidth()).toBe(128);
    navigation.setNavigationWidth(93.6);
    expect(navigation.getNavigationWidth()).toBe(94);
  });

  it('keeps a manual choice usable when storage is blocked', async () => {
    window.localStorage.getItem = () => {
      throw new Error('Storage blocked');
    };
    window.localStorage.setItem = () => {
      throw new Error('Storage blocked');
    };
    const navigation = await import('./navigation-preference');
    expect(navigation.getNavigationWidth()).toBe(56);
    navigation.setNavigationWidth(88);
    expect(navigation.getNavigationWidth()).toBe(88);
  });
});

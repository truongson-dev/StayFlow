import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWidthPreference } from './width-preference';

describe('width preference', () => {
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
  const clamp = (width: number) => Math.min(128, Math.max(56, Math.round(width)));
  const create = (options: Partial<Parameters<typeof createWidthPreference>[0]> = {}) =>
    createWidthPreference({
      key: 'panel-width',
      clamp,
      fallback: () => (narrow ? 56 : 88),
      fallbackQueries: ['(max-width: 479px)'],
      ...options,
    });

  beforeEach(() => {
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

  it('adapts to the window until a manual choice is made, then remembers that choice', () => {
    const preference = create();
    expect(preference.get()).toBe(56);
    narrow = false;
    expect(preference.get()).toBe(88);
    preference.set(56);
    expect(preference.get()).toBe(56);
    expect(create().get()).toBe(56);
  });

  it('propagates other windows and storage clearing, and removes listeners on unmount', () => {
    const preference = create();
    const notify = vi.fn();
    const unsubscribe = preference.subscribe(notify);
    preference.set(88);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(preference.get()).toBe(88);
    stored = '56';
    storageChanged({ key: 'unrelated' });
    expect(preference.get()).toBe(88);
    storageChanged({ key: 'panel-width' });
    expect(preference.get()).toBe(56);
    stored = null;
    narrow = false;
    storageChanged({ key: null });
    expect(preference.get()).toBe(88);
    unsubscribe();
    expect(media.removeEventListener).toHaveBeenCalledWith('change', notify);
    preference.set(56);
    expect(notify).toHaveBeenCalledTimes(3);
  });

  it('rejects invalid stored values and clamps manual widths at both ends', () => {
    stored = 'not-a-number';
    const preference = create();
    expect(preference.get()).toBe(56);
    preference.set(-100);
    expect(preference.get()).toBe(56);
    preference.set(1000);
    expect(preference.get()).toBe(128);
    preference.set(93.6);
    expect(preference.get()).toBe(94);
  });

  it('keeps a manual choice usable when storage is blocked', () => {
    window.localStorage.getItem = () => {
      throw new Error('Storage blocked');
    };
    window.localStorage.setItem = () => {
      throw new Error('Storage blocked');
    };
    const preference = create();
    expect(preference.get()).toBe(56);
    preference.set(88);
    expect(preference.get()).toBe(88);
  });

  it('lets the owner read its own legacy values and clamps what they mean', () => {
    stored = 'collapsed';
    const preference = create({ parse: (text) => (text === 'collapsed' ? 1 : null) });
    expect(preference.get()).toBe(56);
    stored = 'other';
    expect(create({ parse: () => null }).get()).toBe(56);
  });

  it('does not watch the window when the default does not depend on it', () => {
    const preference = create({ fallbackQueries: undefined });
    preference.subscribe(vi.fn())();
    expect(media.addEventListener).not.toHaveBeenCalled();
  });
});

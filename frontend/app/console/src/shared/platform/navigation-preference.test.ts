import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('Console navigation preference', () => {
  let stored: string | null;

  beforeEach(() => {
    vi.resetModules();
    stored = null;
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => stored,
        setItem: (_key: string, value: string) => {
          stored = value;
        },
      },
      matchMedia: () => ({ addEventListener: vi.fn(), removeEventListener: vi.fn(), matches: false }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  it('starts at the default width, remembers a dragged width and keeps it inside the limits', async () => {
    const navigation = await import('./navigation-preference');
    expect(navigation.getNavigationWidth()).toBe(220);
    navigation.setNavigationWidth(300);
    expect(stored).toBe('300');
    vi.resetModules();
    expect((await import('./navigation-preference')).getNavigationWidth()).toBe(300);
    navigation.setNavigationWidth(10);
    expect(navigation.getNavigationWidth()).toBe(76);
    navigation.setNavigationWidth(900);
    expect(navigation.getNavigationWidth()).toBe(320);
  });

  it('reads the earlier collapsed and expanded choice stored under the same key', async () => {
    stored = 'collapsed';
    expect((await import('./navigation-preference')).getNavigationWidth()).toBe(76);
    vi.resetModules();
    stored = 'expanded';
    expect((await import('./navigation-preference')).getNavigationWidth()).toBe(220);
    vi.resetModules();
    stored = 'garbage';
    expect((await import('./navigation-preference')).getNavigationWidth()).toBe(220);
  });

  it('shows icons only below the width where labels no longer fit', async () => {
    const { isNavigationCollapsed, collapsedNavigationWidth, defaultNavigationWidth } =
      await import('./navigation-preference');
    expect(isNavigationCollapsed(collapsedNavigationWidth)).toBe(true);
    expect(isNavigationCollapsed(167)).toBe(true);
    expect(isNavigationCollapsed(168)).toBe(false);
    expect(isNavigationCollapsed(defaultNavigationWidth)).toBe(false);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPanelPreference, writePanelPreference } from './panel-preference';

afterEach(() => vi.unstubAllGlobals());

describe('panel preference', () => {
  it('reads and writes the saved value under its key', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    });
    expect(readPanelPreference('panel')).toBeNull();
    writePanelPreference('panel', 'true');
    expect(readPanelPreference('panel')).toBe('true');
  });

  it('treats unavailable storage as nothing saved and drops writes silently', () => {
    const refuse = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
    expect(readPanelPreference('panel')).toBeNull();
    expect(() => writePanelPreference('panel', 'true')).not.toThrow();
  });
});

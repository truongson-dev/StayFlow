import { describe, expect, it } from 'vitest';
import { GUIDE_TOPICS, LOCALIZED_ROUTES, localizedPath, matchLocalizedPath } from './localized-routes';

describe('localized document routes', () => {
  it('gives every page, language and guide topic its own path', () => {
    const paths = LOCALIZED_ROUTES.map((route) => route.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toHaveLength(3 * 3 + 3 * GUIDE_TOPICS.length);
  });

  it('maps each path back to its page, language and topic', () => {
    for (const { path, ...route } of LOCALIZED_ROUTES) {
      expect(matchLocalizedPath(path)).toEqual(route);
      expect(localizedPath(route.page, route.lang, route.topic)).toBe(path);
    }
  });

  it('switches language by moving to the sibling path', () => {
    expect(localizedPath('privacy', 'vi')).toBe('/chinh-sach-bao-mat');
    expect(localizedPath('privacy', 'en')).toBe('/privacy-policy');
    expect(localizedPath('guide', 'vi', 'guest')).toBe('/huong-dan-su-dung/khach-luu-tru');
    expect(localizedPath('guide', 'ko', 'guest')).toBe('/ko/user-guide/guest');
  });

  it('tolerates a trailing slash and rejects unknown paths', () => {
    expect(matchLocalizedPath('/terms-of-use/')).toEqual({ page: 'terms', lang: 'en', topic: undefined });
    expect(matchLocalizedPath('/huong-dan-su-dung/khong-co')).toBeNull();
    expect(matchLocalizedPath('/')).toBeNull();
  });
});

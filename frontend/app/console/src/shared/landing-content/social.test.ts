import { describe, expect, it } from 'vitest';
import { SOCIAL_LINKS, ZALO_URL } from './social';

describe('social links', () => {
  it('lists each page once with a label and an https address', () => {
    expect(new Set(SOCIAL_LINKS.map((s) => s.id)).size).toBe(SOCIAL_LINKS.length);
    for (const link of SOCIAL_LINKS) {
      expect(link.label.trim()).not.toBe('');
      expect(link.href).toMatch(/^https:\/\//);
    }
  });

  it('opens the official StayFlow Zalo chat', () => {
    expect(ZALO_URL).toBe('https://zalo.me/1535711446015059916');
  });
});

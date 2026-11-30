import { describe, expect, it } from 'vitest';
import { staffRoleIllustrations } from './staff-roles';

describe('staffRoleIllustrations', () => {
  const entries = Object.entries(staffRoleIllustrations);

  it('draws every role as a 64px circle with its own clip id', () => {
    const clipIds = entries.map(([, asset]) => {
      expect(asset.width).toBe(64);
      expect(asset.height).toBe(64);
      expect(asset.xml).toContain('viewBox="0 0 64 64"');
      const id = /<clipPath id="([^"]+)"><circle cx="32" cy="32" r="32"\/>/.exec(asset.xml)?.[1];
      expect(asset.xml).toContain(`clip-path="url(#${id})"`);
      return id;
    });
    expect(new Set(clipIds).size).toBe(entries.length);
  });

  it('gives each role a distinct drawing', () => {
    expect(new Set(entries.map(([, asset]) => asset.xml)).size).toBe(entries.length);
  });
});

import { describe, expect, it } from 'vitest';
import { staffRoleIllustrations } from './staff-role-avatar';

describe('staffRoleIllustrations on mobile', () => {
  const entries = Object.entries(staffRoleIllustrations);

  it('includes receptionist role illustration alongside all base roles', () => {
    expect(staffRoleIllustrations.receptionist).toBeDefined();
    expect(staffRoleIllustrations.receptionist.width).toBe(64);
    expect(staffRoleIllustrations.receptionist.height).toBe(64);
    expect(staffRoleIllustrations.receptionist.xml).toContain('id="role-receptionist"');
    expect(staffRoleIllustrations.receptionist.xml).toContain('viewBox="0 0 64 64"');
  });

  it('draws every role as a 64px circle with its own unique clip id and drawing', () => {
    const clipIds = entries.map(([, asset]) => {
      const id = /<clipPath id="([^"]+)"><circle cx="32" cy="32" r="32"\/>/.exec(asset.xml)?.[1];
      expect(id).toBeDefined();
      return id;
    });
    expect(new Set(clipIds).size).toBe(entries.length);
    expect(new Set(entries.map(([, asset]) => asset.xml)).size).toBe(entries.length);
  });
});

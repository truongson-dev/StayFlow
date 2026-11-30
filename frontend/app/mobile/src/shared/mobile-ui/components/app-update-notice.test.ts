import { describe, expect, it } from 'vitest';
import { compactReleaseLabel } from './app-update-notice';

describe('compact update release label', () => {
  it('combines version and build without repeating explanatory copy', () => {
    expect(compactReleaseLabel('0.1.15', '2611')).toBe('v0.1.15 · #2611');
    expect(compactReleaseLabel('v0.1.15', undefined)).toBe('v0.1.15');
    expect(compactReleaseLabel(undefined, '2611')).toBe('#2611');
  });
});

import { describe, expect, it } from 'vitest';
import { extensionReleaseBuild } from './release-build';

describe('extension release build', () => {
  it('shows the CI run of a staging build and nothing for a production build', () => {
    expect(extensionReleaseBuild({ version: '0.1.12', build: '0.1.12.3294' })).toBe('3294');
    expect(extensionReleaseBuild({ version: '0.1.12', build: '0.1.12' })).toBeUndefined();
    expect(extensionReleaseBuild({ version: '0.1.12' })).toBeUndefined();
    expect(extensionReleaseBuild(null)).toBeUndefined();
  });
});

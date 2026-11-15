import { describe, expect, it } from 'vitest';
import { releaseManifestVersion } from './release-version';

describe('releaseManifestVersion', () => {
  it('keeps X.Y.Z for production and local builds', () => {
    expect(releaseManifestVersion('0.1.12', undefined)).toEqual({ version: '0.1.12' });
    expect(releaseManifestVersion('0.1.12', '')).toEqual({ version: '0.1.12' });
  });

  it('appends the staging run as a fourth part and shows X.Y.Z', () => {
    expect(releaseManifestVersion('0.1.12', '5200')).toEqual({ version: '0.1.12.5200', version_name: '0.1.12' });
    expect(releaseManifestVersion('0.1.12', '65535').version).toBe('0.1.12.65535');
  });

  it('refuses a run Chrome cannot order or a malformed package version', () => {
    for (const run of ['0', '65536', '12a', '-1']) expect(() => releaseManifestVersion('0.1.12', run)).toThrow();
    expect(() => releaseManifestVersion('0.1', '5')).toThrow();
  });
});

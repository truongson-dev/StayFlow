import { describe, expect, it } from 'vitest';
import { isNewerAppBuild } from './app-update-policy';

describe('app update policy', () => {
  it('compares builds part by part as numbers and never offers a malformed or older build', () => {
    expect(isNewerAppBuild('3300', '3294')).toBe(true);
    expect(isNewerAppBuild('10000', '9999')).toBe(true);
    expect(isNewerAppBuild('3294', '3294')).toBe(false);
    expect(isNewerAppBuild('3200', '3294')).toBe(false);
    // iOS: staging `<N-1>.<run>`, production `N`.
    expect(isNewerAppBuild('12.3300', '12.3294')).toBe(true);
    expect(isNewerAppBuild('13', '12.3294')).toBe(true);
    expect(isNewerAppBuild('12.3294', '13')).toBe(false);
    // Extension: staging `X.Y.Z.<run>`, production `X.Y.Z`.
    expect(isNewerAppBuild('0.1.12.3294', '0.1.12')).toBe(true);
    expect(isNewerAppBuild('0.1.13', '0.1.12.3294')).toBe(true);
    expect(isNewerAppBuild('0.1.12', '0.1.12.0')).toBe(false);
    for (const invalid of ['', 'latest', '1.2.3.4.5', '1..2', '12345678901', '-1', '1e3'])
      expect(isNewerAppBuild(invalid, '1')).toBe(false);
    expect(isNewerAppBuild('5', 'rc_1')).toBe(false);
  });
});

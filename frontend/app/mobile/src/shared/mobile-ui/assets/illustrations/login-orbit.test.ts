import { describe, expect, it } from 'vitest';
import { loginOrbitAsset } from './login-orbit';

describe('login operations orbit', () => {
  it('keeps two oversized gradient rings clipped by the right edge behind the growth illustration', () => {
    expect(loginOrbitAsset.width).toBe(390);
    expect(loginOrbitAsset.height).toBe(248);
    expect(loginOrbitAsset.xml.match(/<ellipse cx="318"/g)).toHaveLength(2);
    expect(loginOrbitAsset.xml).toContain('rx="142" ry="142"');
    expect(loginOrbitAsset.xml).toContain('rx="104" ry="104"');
    expect(loginOrbitAsset.xml).toContain('id="orbitOuter"');
    expect(loginOrbitAsset.xml).toContain('id="orbitInner"');
    expect(loginOrbitAsset.xml).toContain('stroke="url(#orbitOuter)"');
    expect(loginOrbitAsset.xml).toContain('stroke="url(#orbitInner)"');
    expect(loginOrbitAsset.xml).toContain('x1="0%" y1="0%" x2="100%" y2="0%"');
    expect(loginOrbitAsset.xml).toContain('id="growth"');
    expect(loginOrbitAsset.xml).not.toContain('id="hotel"');
    expect(loginOrbitAsset.xml).not.toContain('id="management"');
  });
});

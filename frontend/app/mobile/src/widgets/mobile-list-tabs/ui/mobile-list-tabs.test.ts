import { describe, expect, it } from 'vitest';

import { liquidTabPressStyle, liquidTabSurfaceAsset } from './liquid-tab-surface';

describe('liquid notification tabs', () => {
  it('creates only the continuous curved white selection surface', () => {
    const asset = liquidTabSurfaceAsset(180, 44, '#ffffff', 32);

    expect(asset.xml.match(/<path/g)).toHaveLength(1);
    expect(asset.xml).toContain('fill="#ffffff"');
    // Ensure both left and right shoulders have dual Bezier curves (total 4 cubic Beziers)
    expect(asset.xml.match(/C/g)).toHaveLength(4);
    expect(asset.uri).toMatch(/^data:image\/svg\+xml,/);
  });

  it('keeps the pressed tab transparent instead of drawing a white rectangle', () => {
    expect(liquidTabPressStyle).toMatchObject({ backgroundColor: 'transparent' });
  });
});

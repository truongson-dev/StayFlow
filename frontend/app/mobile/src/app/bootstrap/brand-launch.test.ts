import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  AccessibilityInfo: {},
  Animated: {},
  Easing: {},
  StyleSheet: { absoluteFillObject: {}, create: (styles: unknown) => styles },
  View: 'View',
}));
vi.mock('@di/ui', () => ({
  SvgAsset: 'SvgAsset',
  diidCompanyAsset: {
    xml: '<svg><defs></defs><path fill="url(#diid-background)" d="M0 0H512V512H0Z"/><path fill="#fff"/></svg>',
    width: 512,
    height: 512,
  },
}));

import { brandLaunchFrame } from './brand-launch';

describe('brand launch motion', () => {
  it('draws the arrow before resolving the company mark and then reveals the app', () => {
    const start = brandLaunchFrame(0);
    const reveal = brandLaunchFrame(0.5);
    const end = brandLaunchFrame(1);

    expect(start.arrowProgress).toBeCloseTo(0.06);
    expect(start.logoOpacity).toBe(0);
    expect(start.logoScale).toBeCloseTo(0.82);
    expect(reveal.arrowProgress).toBeGreaterThan(0.9);
    expect(end.logoScale).toBe(1);
    expect(end.screenOpacity).toBe(0);
  });

  it('uses a static logo and crossfade when Reduce Motion is enabled', () => {
    const reduced = brandLaunchFrame(0, true);
    expect(reduced).toMatchObject({
      arrowOpacity: 0,
      logoOpacity: 1,
      logoScale: 1,
      screenOpacity: 1,
    });
    expect(brandLaunchFrame(1, true).screenOpacity).toBe(0);
  });
});

vi.mock('../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

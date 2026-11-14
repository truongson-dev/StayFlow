import { expect, it, vi } from 'vitest';

vi.mock('@di/ui', () => ({
  SvgAsset: 'SvgAsset',
  useApplicationColor: (role: string) => (role === 'mobileActionLink' ? '#16849A' : '#6B7785'),
}));

import { IconsaxNavigationIcon } from './navigation-icons';

it('renders the reference-style home as an outlined house with a centered door', () => {
  const icon = IconsaxNavigationIcon({ active: false, name: 'home' });
  const xml = icon.props.asset.xml as string;

  expect(xml).toContain('stroke="#6B7785"');
  expect(xml).toContain('stroke-width="2"');
  expect(xml).toContain('stroke-linejoin="round"');
  expect(xml).toContain('M9.25 22V15.25');
});

it('uses the matching filled variant for the selected home without changing its geometry', () => {
  const icon = IconsaxNavigationIcon({ active: true, name: 'home' });
  const xml = icon.props.asset.xml as string;

  expect(xml).toContain('fill="#16849A"');
  expect(xml).toContain('fill-rule="evenodd"');
  expect(xml).toContain('M3 11.65');
  expect(xml).toContain('M9.25 22V15.25');
  expect(xml).not.toContain('stroke-width="2.8"');
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

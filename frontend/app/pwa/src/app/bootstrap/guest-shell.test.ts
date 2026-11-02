import * as React from 'react';
import { expect, it, vi } from 'vitest';

const viewport = vi.hoisted(() => ({ value: { width: 390, height: 844 } }));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    ['Globe', 'Bed', 'Button', 'SvgAsset', 'diidCompanyAsset', 'Moon', 'Sun', 'Text', 'XStack', 'YStack'].map(
      (name) => [name, name],
    ),
  ),
);
vi.mock('@di/ui/desktop.web', () => ({ CardActionsMenu: 'CardActionsMenu' }));
vi.mock('@/shared/platform', () => ({ setGuestLanguage: vi.fn(), useGuestViewport: () => viewport.value }));
vi.mock('@/shared/lib', () => ({ useGuestText: () => ({ t: (key: string) => key, locale: 'vi' }) }));
vi.mock('../config/ui', () => ({ guestFontFamily: 'sans-serif' }));
vi.stubGlobal('React', React);

import { GuestShell } from './guest-shell';

const shell = () =>
  GuestShell({
    theme: 'light',
    setTheme: vi.fn(),
    hotel: { accommodationName: 'Khách sạn Demo', roomCode: '304' },
    children: null,
  }) as unknown as { props: Record<string, unknown> };

it('keeps the full screen height when a keyboard shrinks the viewport the hooks report', () => {
  expect(shell().props['data-pwa-shell']).toBe(true);
  expect(shell().props.height).toBe('100dvh');
  // iOS pans the page when the keyboard opens: a shell sized to the shrinking viewport would leave the screen blank.
  viewport.value = { width: 390, height: 508 };
  expect(shell().props.height).toBe('100dvh');
});

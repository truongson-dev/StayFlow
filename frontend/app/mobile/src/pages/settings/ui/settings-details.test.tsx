import { isValidElement, type ReactNode } from 'react';
import type * as ReactModule from 'react';
import { expect, it, vi } from 'vitest';
import type { HttpClient } from '@repo/shared/api';

const preferences = vi.hoisted(() => ({
  setAppearanceTheme: vi.fn().mockResolvedValue(undefined),
  openFontSettings: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useEffect: vi.fn(),
  useState: (value: unknown) => [value, vi.fn()],
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));
vi.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: () => ({ data: { permissionCodes: [], roleCodes: [] }, isPending: false, isError: false }),
}));
vi.mock('../../../shared/ui', () => ({ MobileDialog: 'ContentDialog' }));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'ToastNotice',
      'Button',
      'ContentActionCard',
      'InteractionRow',
      'Check',
      'ChevronRight',
      'Disclosure',
      'Moon',
      'ShieldCheck',
      'Sun',
      'LoadFailedState',
      'LoadingSkeleton',
      'Stack',
      'Text',
      'XStack',
    ].map((name) => [name, name]),
  ),
  useUiText: () => ({}),
}));
vi.mock('../../../shared/lib', () => ({
  markText: (value: string) => value,
  subscribeAppForeground: vi.fn(),
  useMobileText: () => ({ t: (value: string) => value, dateLocale: 'vi', errorText: String }),
}));
vi.mock('../../../shared/platform', () => ({
  getAppearanceTheme: () => 'light',
  subscribeAppearanceTheme: vi.fn(),
  setAppearanceTheme: preferences.setAppearanceTheme,
  openFontSettings: preferences.openFontSettings,
  getNotificationSoundState: vi.fn(),
  openNotificationSoundSettings: vi.fn(),
  openHotelContact: vi.fn(),
  getAppLanguage: () => 'vi',
  subscribeAppLanguage: vi.fn(),
  setAppLanguage: vi.fn(),
  openUserGuide: vi.fn(),
}));
vi.mock('./settings-guide', () => ({ SettingsGuide: 'SettingsGuide' }));

import { SettingsDetails } from './settings-details';

interface ElementProps {
  children?: ReactNode;
  footer?: ReactNode;
  'aria-label'?: string;
  testID?: string;
  minHeight?: number;
  onPress?: () => void;
}

function elements(node: ReactNode): React.ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<ElementProps>(node)) return [];
  return [node, ...elements(node.props.children), ...elements(node.props.footer)];
}

it('closes the appearance popup after a new theme is saved', async () => {
  const onClose = vi.fn();
  const tree = SettingsDetails({
    detail: 'preferences',
    identity: {
      type: 'STAFF',
      id: 'staff',
      email: 'staff@example.test',
      name: 'Staff',
      accommodationId: 'hotel',
      accommodationName: 'Hotel',
      roleCodes: [],
      permissionCodes: [],
      roomCode: null,
    },
    dependencies: { client: {} as HttpClient, sessionScope: 'scope', accommodationId: 'hotel' },
    onClose,
  });
  const darkTheme = elements(tree).find((node) => node.props['aria-label'] === 'Tối');

  darkTheme?.props.onPress?.();

  await vi.waitFor(() => {
    expect(preferences.setAppearanceTheme).toHaveBeenCalledWith('dark');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

it('presents device text size as a prominent accessible setting row', async () => {
  const tree = SettingsDetails({
    detail: 'preferences',
    identity: {
      type: 'STAFF',
      id: 'staff',
      email: 'staff@example.test',
      name: 'Staff',
      accommodationId: 'hotel',
      accommodationName: 'Hotel',
      roleCodes: [],
      permissionCodes: [],
      roomCode: null,
    },
    dependencies: { client: {} as HttpClient, sessionScope: 'scope', accommodationId: 'hotel' },
    onClose: vi.fn(),
  });
  const row = elements(tree).find((node) => node.props.testID === 'device-font-size-setting');

  expect(row?.type).toBe('InteractionRow');
  expect(row?.props.minHeight).toBe(60);
  expect(row?.props['aria-label']).toBe('Cỡ chữ trên thiết bị. Theo thiết bị');
  expect(elements(row).some((node) => node.type === 'ChevronRight')).toBe(true);

  row?.props.onPress?.();
  await vi.waitFor(() => expect(preferences.openFontSettings).toHaveBeenCalledOnce());
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

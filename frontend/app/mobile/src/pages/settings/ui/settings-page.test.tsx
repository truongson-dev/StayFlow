import { beforeEach, expect, it, vi } from 'vitest';
import { isValidElement, type ReactNode } from 'react';
import type * as ReactModule from 'react';
const dialog = vi.hoisted(() => ({ open: false }));
beforeEach(() => {
  dialog.open = false;
});
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useState: (value: unknown) => [value === false ? dialog.open : value, vi.fn()],
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
}));
vi.mock('@di/ui/option-dialog.native', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('react-native', () => ({
  Image: 'Image',
  ImageBackground: 'ImageBackground',
  Modal: 'Modal',
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'ToastNotice',
      'Button',
      'ContentActionCard',
      'Clock',
      'Stack',
      'SvgAsset',
      'Text',
      'UserRound',
      'MessageSquareText',
      'XStack',
      'Building2',
      'SlidersHorizontal',
      'ChevronRight',
      'settingsLobbyAsset',
      'HelpCircle',
      'ShieldCheck',
      'Clipboard',
      'Sun',
      'Volume2',
      'Globe',
      'LogOut',
      'ArrowLeft',
    ].map((name) => [name, name]),
  ),
}));
vi.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: () => ({
    data: { name: 'Cached private hotel', address: 'Cached private address', status: 'active' },
  }),
}));
vi.mock('./settings-details', () => ({ SettingsDetails: 'SettingsDetails' }));
vi.mock('../../../shared/lib', () => ({
  mobileDarkCardFrame: {},
  useMobileIconFrame: () => ({ color: 'currentColor', darkFrame: {} }),
  useMobileText: () => ({ t: (s: string) => s, formatClock: String, errorText: String }),
}));
vi.mock('../../../shared/platform', () => ({
  appVersion: 'test',
  getAppLanguage: () => 'vi',
  subscribeAppLanguage: vi.fn(),
  openPrivacyPolicy: vi.fn(),
  openTermsOfUse: vi.fn(),
}));
import { SettingsItem, SettingsPage, SettingsSection } from './settings-page';
import type { HttpClient } from '@repo/shared/api';

function textOf(node: unknown): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props: { children?: unknown; label?: unknown; subtitle?: unknown; title?: unknown } })
      .props;
    return [props.title, props.label, props.subtitle, props.children].map(textOf).join(' ');
  }
  return '';
}
function page(operationalEnabled: boolean, overrides: Partial<Parameters<typeof SettingsPage>[0]> = {}) {
  return SettingsPage({
    operationalEnabled,
    dependencies: { client: {} as HttpClient, sessionScope: 'scope', accommodationId: 'hotel' },
    identity: { type: 'STAFF', id: 'staff', email: 'staff@example.test', accommodationId: 'hotel' } as Parameters<
      typeof SettingsPage
    >[0]['identity'],
    busy: false,
    error: null,
    onSignOut: vi.fn(),
    ...overrides,
  });
}
it('hides cached hotel data outside duty while retaining personal settings', () => {
  const text = textOf(page(false));
  expect(text).not.toContain('Cached private hotel');
  expect(text).not.toContain('Cached private address');
  expect(text).not.toContain('Yêu cầu hỗ trợ');
  expect(text).toContain('Ngôn ngữ');
});
it('renders hotel data after operational admission', () => {
  expect(textOf(page(true))).toContain('Cached private hotel');
});
it('keeps personal and utility rows to icon, title and chevron without extra copy', () => {
  const text = textOf(page(true, { onEndShift: vi.fn(), onSupport: vi.fn(), onShowGuide: vi.fn() }));
  expect(text).toContain('Hồ sơ cá nhân');
  expect(text).toContain('Kết thúc ca làm');
  expect(text).not.toContain('Âm báo cho công việc và tin nhắn mới');
  expect(text).not.toContain('Gửi yêu cầu và theo dõi phản hồi');
});
it('places the compact hotel summary above the settings sections', () => {
  const tree = elements(page(true, { onAccommodation: vi.fn(), onConfiguration: vi.fn() }));
  expect(tree.find((node) => node.props.testID === 'settings-hotel-hero')).toBeDefined();
  expect(tree.find((node) => node.props.testID === 'settings-hotel-card')).toBeDefined();
  const text = textOf(page(true, { onAccommodation: vi.fn(), onConfiguration: vi.fn() }));
  expect(text).toContain('Thông tin khách sạn');
  expect(text).toContain('Hồ sơ và liên hệ');
  expect(text).toContain('Cấu hình khách sạn');
  expect(text).toContain('Nghiệp vụ và hệ thống');
});
it('uses the themed application surface shared with notifications without a decorative settings gradient', () => {
  expect(page(true).props.backgroundColor).toBe('$operationsSurfaceSubtleThemed');
  expect(page(true).props['$theme-dark']).toBeUndefined();
  expect(page(true).props.style).toBeUndefined();
  expect(elements(page(true)).find((node) => node.props.testID === 'settings-theme-gradient')).toBeUndefined();
});
it('keeps hotel actions on one line and section headings visually stronger', () => {
  const row = elements(
    SettingsItem({
      label: 'Thông tin khách sạn',
      subtitle: 'Hồ sơ và liên hệ',
      icon: 'icon',
      disabled: false,
      onPress: vi.fn(),
      roomy: true,
    }),
  );
  const title = row.find((node) => node.props.children === 'Thông tin khách sạn');
  expect(title?.props.numberOfLines).toBe(1);
  expect(title?.props.fontSize).toBe(15);
  expect(title?.props.adjustsFontSizeToFit).toBeUndefined();
  expect(title?.props.fontWeight).toBe('500');
  expect(row.find((node) => node.props.minHeight === 62)?.props.gap).toBe(12);

  const section = elements(SettingsSection({ title: 'Cá nhân', children: 'row' }));
  const heading = section.find((node) => node.props.children === 'Cá nhân');
  expect(heading?.props.fontSize).toBe(15);
  expect(heading?.props.lineHeight).toBe(20);
  expect(heading?.props.fontWeight).toBe('bold');
  expect(heading?.props.color).toBe('$operationsTextThemed');
});
it('removes the Settings header and the standalone hotel profile action', () => {
  const tree = elements(page(true, { onAccommodation: vi.fn(), onConfiguration: vi.fn() }));
  expect(tree.find((node) => node.type === 'ArrowLeft')).toBeUndefined();
  expect(tree.find((node) => node.props.children === 'Cài đặt')).toBeUndefined();
  expect(tree.find((node) => node.props.children === 'Hồ sơ')).toBeUndefined();
});

interface ElementProps {
  children?: ReactNode;
  footer?: ReactNode;
  title?: string;
  testID?: string;
  style?: object;
  disabled?: boolean;
  onPress?: () => void;
  visible?: boolean;
  transparent?: boolean;
  animationType?: string;
  backgroundColor?: string;
  borderTopLeftRadius?: number;
  paddingBottom?: number;
  fontSize?: number;
  lineHeight?: number;
  fontWeight?: string;
  gap?: number;
  minHeight?: number;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  color?: string;
  colors?: string[];
}
function elements(node: ReactNode): React.ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<ElementProps>(node)) return [];
  return [node, ...elements(node.props.children), ...elements(node.props.footer)];
}
it('keeps stop errors in the confirmation and lets the user retry or stay', () => {
  dialog.open = true;
  const onSignOut = vi.fn();
  const tree = elements(page(true, { error: 'Stop failed', onSignOut, onEndShift: vi.fn() }));
  const confirmation = tree.find((node) => node.type === 'Modal');
  expect(confirmation).toBeDefined();
  expect(textOf(confirmation)).toContain('Stop failed');
  expect(textOf(confirmation)).toContain('Bạn có chắc chắn muốn đăng xuất?');
  expect(textOf(confirmation)).toContain('Thao tác này kết thúc ca làm hiện tại');
  const retry = tree.find((node) => node.props.children === 'Xác nhận');
  expect(retry?.props.disabled).toBe(false);
  retry?.props.onPress?.();
  expect(onSignOut).toHaveBeenCalledOnce();
  expect(tree.find((node) => node.props.children === 'Hủy')?.props.disabled).toBe(false);
});
it('disables confirm and stay throughout the composed sign-out operation', () => {
  dialog.open = true;
  const tree = elements(page(true, { busy: true, onEndShift: vi.fn() }));
  expect(tree.find((node) => node.props.children === 'Đang đăng xuất…')?.props.disabled).toBe(true);
  expect(tree.find((node) => node.props.children === 'Hủy')?.props.disabled).toBe(true);
});
it('shows sign-out as a themed bottom sheet with a blue primary action', () => {
  dialog.open = true;
  const tree = elements(page(false));
  const modal = tree.find((node) => node.type === 'Modal');
  const sheet = tree.find(
    (node) => node.props.borderTopLeftRadius === 24 && node.props.backgroundColor === '$surfaceWhiteThemed',
  );
  const confirm = tree.find((node) => node.props.children === 'Xác nhận');
  const content = tree.find((node) => node.props.paddingBottom === 28);
  expect(modal?.props.visible).toBe(true);
  expect(modal?.props.transparent).toBe(true);
  expect(modal?.props.animationType).toBe('slide');
  expect(sheet).toBeDefined();
  expect(content).toBeDefined();
  expect(confirm?.props.backgroundColor).toBe('$mobileActionLink');
});
it('keeps the off-duty confirmation text', () => {
  dialog.open = true;
  expect(textOf(page(false))).toContain('Bạn sẽ ngắt kết nối bộ đàm và đăng xuất trên thiết bị này.');
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '#F9F8FE',
}));

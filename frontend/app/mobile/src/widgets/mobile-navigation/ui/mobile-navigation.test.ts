import type * as ReactModule from 'react';
import { expect, it, vi } from 'vitest';
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useEffect: vi.fn(),
  useRef: () => ({ current: false }),
  useState: (value: unknown) => [value === 0 ? 390 : value, vi.fn()],
}));
vi.mock('react-native', () => ({
  AccessibilityInfo: {
    addEventListener: () => ({ remove: vi.fn() }),
    isReduceMotionEnabled: () => Promise.resolve(true),
  },
  Animated: {
    Value: class {
      constructor(public value: number) {}
      setValue(value: number) {
        this.value = value;
      }
      stopAnimation() {}
    },
    View: 'AnimatedView',
  },
  Easing: {
    bezier: vi.fn(() => (value: number) => value),
    out: vi.fn((value) => value),
    quad: vi.fn(),
  },
  StyleSheet: { absoluteFill: {} },
}));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
vi.mock('@di/ui', () => ({
  useApplicationColor: (role: string) =>
    ({
      surfaceWhiteThemed: '#10191D',
      operationsAccentThemed: '#79C6DA',
      operationsBorderThemed: '#294B55',
      neutralDivider: '#52616A',
    })[role] ?? '#ffffff',
  OnboardingAnchor: 'OnboardingAnchor',
  Bell: 'Bell',
  Settings: 'Settings',
  YStack: 'YStack',
  House: 'House',
  ListChecks: 'ListChecks',
  QrCode: 'QrCode',
  Button: 'Button',
  Stack: 'Stack',
  SvgAsset: 'SvgAsset',
  Text: 'Text',
  Users: 'Users',
  XStack: 'XStack',
  mobileHomeAsset: {},
  mobileHomeInactiveAsset: {},
  mobileVoiceMicrophoneAsset: {},
  mobileTasksAsset: {},
  mobileTasksActiveAsset: {},
}));
vi.mock('./voice-mic', () => ({ VoiceMic: 'VoiceMic' }));
vi.mock('../../../shared/lib', () => ({ useMobileText: () => ({ t: (key: string) => key }) }));
import { MobileNavigation } from './mobile-navigation';
function button(tree: ReturnType<typeof MobileNavigation>, label: string) {
  type Element = ReactModule.ReactElement<{ 'aria-label'?: string; children?: unknown }>;
  function find(value: unknown): Element | undefined {
    if (Array.isArray(value)) return value.map(find).find(Boolean);
    if (!value || typeof value !== 'object' || !('props' in value)) return;
    const element = value as Element;
    return element.props['aria-label'] === label ? element : find(element.props.children);
  }
  const found = find(tree);
  if (!found) throw new Error(`Missing navigation action: ${label}`);
  return found.props as typeof tree.props;
}
function navigation(canTalk = true, channelSelected = canTalk) {
  const callbacks = {
    onHome: vi.fn(),
    onSettings: vi.fn(),
    onChannels: vi.fn(),
    onTalkStart: vi.fn(),
    onTalkEnd: vi.fn(),
    onTalkUnavailable: vi.fn(),
  };
  const tree = MobileNavigation({ selected: 'channels', busy: false, canTalk, channelSelected, ...callbacks });
  const mic = button(tree, 'Bộ đàm');
  return { mic, ...callbacks };
}
it('uses the themed navigation surface and only its own compact bottom padding without blur', () => {
  const tree = MobileNavigation({ selected: 'home', busy: false, onHome: vi.fn(), onSettings: vi.fn() });
  type Element = ReactModule.ReactElement<{
    asset?: { xml?: string };
    height?: number;
    backgroundColor?: string;
    children?: unknown;
  }>;
  const children = (tree.props.children as unknown[]).filter(Boolean) as Element[];
  const bottomPadding = children.find((child) => child.type === 'YStack' && child.props.height === 4);
  function findSurface(value: unknown): Element | undefined {
    if (Array.isArray(value)) return value.map(findSurface).find(Boolean);
    if (!value || typeof value !== 'object' || !('props' in value)) return undefined;
    const element = value as Element;
    return element.type === 'SvgAsset' ? element : findSurface(element.props.children);
  }
  const surface = findSurface(tree);
  expect(tree.props.paddingTop).toBe(24);
  expect(bottomPadding?.props.backgroundColor).toBe('$surfaceWhiteThemed');
  expect(children.some((child) => child.type === 'BlurView')).toBe(false);
  expect(surface?.props.asset?.xml).toContain('<path fill="#10191D"');
  expect(surface?.props.asset?.xml).toContain('stroke="#52616A"');
  expect(surface?.props.asset?.xml).toContain('stroke="#10191D"');
  expect(surface?.props.asset?.xml).not.toContain('stop-color="#79C6DA"');
  expect(surface?.props.asset?.xml).not.toContain('id="topEdge"');
  expect(surface?.props.asset?.xml).not.toContain('stroke="#79C6DA"');
  expect(surface?.props.asset?.xml).not.toContain('glassFill');
});

it('does not add rectangular background strips around the raised navigation curve', () => {
  const settings = MobileNavigation({
    selected: 'settings',
    busy: false,
    onHome: vi.fn(),
    onSettings: vi.fn(),
  });
  const home = MobileNavigation({ selected: 'home', busy: false, onHome: vi.fn(), onSettings: vi.fn() });

  expect(settings.props.backgroundColor).toBeUndefined();
  expect(home.props.backgroundColor).toBeUndefined();
});
it('slides and collapses the navigation while the chat keyboard is open', () => {
  const tree = MobileNavigation({
    hidden: true,
    selected: 'channels',
    busy: false,
    onHome: vi.fn(),
    onSettings: vi.fn(),
    onChannels: vi.fn(),
  });
  expect(tree.props.height).toBe(0);
  expect(tree.props.opacity).toBe(0);
  expect(tree.props.y).toBe(24);
  expect(tree.props.pointerEvents).toBe('none');
  expect(tree.props.transition).toEqual(['quick', { duration: 220, easing: expect.any(Function) }]);
  expect(tree.props.marginTop).toBe(0);
  expect(tree.props.animateOnly).toEqual(['height', 'marginTop', 'opacity', 'transform']);
});
it('overlaps only the raised curve so page content is visible beside it', () => {
  const tree = MobileNavigation({
    selected: 'home',
    busy: false,
    onHome: vi.fn(),
    onSettings: vi.fn(),
    onChannels: vi.fn(),
  });
  expect(tree.props.marginTop).toBe(-24);
  expect(tree.props.height + tree.props.marginTop).toBe(76 + 4);
  expect(tree.props.y).toBe(8);
  expect(tree.props.pointerEvents).toBe('box-none');
});
it('a disconnected tap opens the picker without transmitting', () => {
  const nav = navigation(false);
  expect(nav.mic.hitSlop).toBe(12);
  expect(nav.mic.hoverStyle.backgroundColor).toBe('transparent');
  expect(nav.mic.pressStyle.backgroundColor).toBe('transparent');
  nav.mic.onPressIn();
  nav.mic.onPressOut();
  nav.mic.onPress();
  expect(nav.onChannels).toHaveBeenCalledOnce();
  expect(nav.onTalkStart).not.toHaveBeenCalled();
});
it('a connected tap opens the picker; holding starts talk until release', () => {
  const nav = navigation();
  nav.mic.onPressIn();
  nav.mic.onPressOut();
  nav.mic.onPress();
  expect(nav.onChannels).toHaveBeenCalledOnce();
  expect(nav.onTalkStart).not.toHaveBeenCalled();

  nav.mic.onPressIn();
  nav.mic.onLongPress();
  expect(nav.onTalkStart).toHaveBeenCalledOnce();
  nav.mic.onPressOut();
  nav.mic.onPress();
  expect(nav.onTalkEnd).toHaveBeenCalledOnce();
  expect(nav.onChannels).toHaveBeenCalledOnce();
});

it('accepts only the first navigation action from a rapid cluster of taps', () => {
  const onHome = vi.fn();
  const tree = MobileNavigation({ selected: 'settings', busy: false, onHome, onSettings: vi.fn() });
  const home = button(tree, 'Trang chủ');

  home.onPress();
  home.onPress();
  home.onPress();

  expect(onHome).toHaveBeenCalledOnce();
  expect(home.pressStyle.scale).toBe(0.98);
  expect(home.hitSlop).toBe(12);
});

it('allows an immediate tap on a different destination', () => {
  const onHome = vi.fn();
  const onSettings = vi.fn();
  const tree = MobileNavigation({ selected: 'home', busy: false, onHome, onSettings });

  button(tree, 'Trang chủ').onPress();
  button(tree, 'Cài đặt').onPress();

  expect(onHome).toHaveBeenCalledOnce();
  expect(onSettings).toHaveBeenCalledOnce();
});

it('uses the selected tab for the raised curve and does not draw an underline', () => {
  const { mic } = navigation();
  type Element = ReactModule.ReactElement<{ height?: number }>;
  const children = (mic.children as unknown[]).filter(Boolean) as Element[];
  expect(children.some((child) => child.type === 'YStack' && child.props.height === 3)).toBe(false);
});

it('keeps the walkie-talkie as a raised 72-point center action with a high-contrast dark label', () => {
  const { mic } = navigation();
  type Element = ReactModule.ReactElement<{
    width?: number;
    height?: number;
    fontSize?: number;
    fontWeight?: string;
    color?: string;
    '$theme-dark'?: { color?: string };
  }>;
  const children = (mic.children as unknown[]).filter(Boolean) as Element[];
  const buttonShell = children.find((child) => child.type === 'YStack' && child.props.width === 72);
  const label = children.find((child) => child.type === 'Text');
  expect(buttonShell?.props.height).toBe(72);
  expect(label?.props.fontSize).toBe(12);
  expect(label?.props.fontWeight).toBe('500');
  expect(label?.props.color).toBe('$mobileTextTertiary');
  expect(label?.props['$theme-dark']?.color).toBe('$surfaceWhite');
  expect(mic.pressStyle.scale).toBe(1);
});

it('notifies when a hold starts before the radio is connected to a channel', () => {
  const nav = navigation(false);
  nav.mic.onPressIn();
  nav.mic.onLongPress();
  nav.mic.onPressOut();
  nav.mic.onPress();
  expect(nav.onTalkUnavailable).toHaveBeenCalledOnce();
  expect(nav.onTalkStart).not.toHaveBeenCalled();
  expect(nav.onChannels).not.toHaveBeenCalled();
});

it('never starts push-to-talk before a channel is selected, even if the voice state is stale', () => {
  const nav = navigation(true, false);
  nav.mic.onPressIn();
  nav.mic.onLongPress();
  nav.mic.onPressOut();
  nav.mic.onPress();
  expect(nav.onTalkUnavailable).toHaveBeenCalledOnce();
  expect(nav.onTalkStart).not.toHaveBeenCalled();
  expect(nav.onTalkEnd).not.toHaveBeenCalled();
  expect(nav.onChannels).not.toHaveBeenCalled();
});

it('allows opening the channel picker while connecting', () => {
  const onChannels = vi.fn();
  const tree = MobileNavigation({
    selected: 'channels',
    busy: false,
    connecting: true,
    onHome: vi.fn(),
    onSettings: vi.fn(),
    onChannels,
    onTalkEnd: vi.fn(),
  });
  const mic = button(tree, 'Bộ đàm');
  expect(mic.accessibilityState.busy).toBe(true);
  mic.onPressIn();
  mic.onPressOut();
  mic.onPress();
  expect(onChannels).toHaveBeenCalledOnce();
});

it('keeps every destination at its definite height inside its onboarding anchor', () => {
  // A column anchor turns a button's flex into a zero flex basis, collapsing the bar under its icons (Android).
  type Element = ReactModule.ReactElement<{
    id?: string;
    flex?: number;
    width?: number;
    height?: number;
    marginTop?: number;
    alignSelf?: string;
    borderRadius?: number;
    children?: unknown;
  }>;
  const tree = MobileNavigation({
    selected: 'home',
    busy: false,
    onHome: vi.fn(),
    onSettings: vi.fn(),
    onChannels: vi.fn(),
    onManagement: vi.fn(),
    onNotifications: vi.fn(),
  });
  function anchors(value: unknown): Element[] {
    if (Array.isArray(value)) return value.flatMap(anchors);
    if (!value || typeof value !== 'object' || !('props' in value)) return [];
    const element = value as Element;
    return [...(element.type === 'OnboardingAnchor' ? [element] : []), ...anchors(element.props.children)];
  }
  const navigationAnchors = anchors(tree);
  expect(navigationAnchors.map((anchor) => anchor.props.id)).toEqual([
    'mobile:home',
    'mobile:management',
    'mobile:voice',
    'mobile:notifications',
    'mobile:settings',
  ]);
  for (const anchor of navigationAnchors) {
    const destination = anchor.props.children as Element;
    expect(anchor.props.flex).toBe(1);
    if (destination.type === 'Button') {
      expect(destination.props.height).toBe(100);
    }
  }
});

it('replaces Tasks with the receptionist check-in action when supplied', () => {
  const onTasks = vi.fn();
  const onCheckIn = vi.fn();
  const tree = MobileNavigation({
    selected: 'check-in',
    busy: false,
    onHome: vi.fn(),
    onSettings: vi.fn(),
    onTasks,
    onCheckIn,
  });
  const action = button(tree, 'Check-in');
  expect(action['aria-label']).toBe('Check-in');
  expect(action.accessibilityState.selected).toBe(true);
  action.onPress();
  expect(onCheckIn).toHaveBeenCalledOnce();
  expect(onTasks).not.toHaveBeenCalled();
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));

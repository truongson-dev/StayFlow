import { Easing } from 'react-native';
import { useRef, useState, type ReactNode } from 'react';
import { IconsaxNavigationIcon } from './navigation-icons';
import { VoiceMic } from './voice-mic';
import {
  OnboardingAnchor,
  Button,
  ListChecks,
  QrCode,
  SvgAsset,
  Text,
  XStack,
  YStack,
  useApplicationColor,
} from '../../../shared/mobile-ui';
import { useMobileText } from '../../../shared/lib';

type NavigationKey = 'home' | 'channels' | 'tasks' | 'check-in' | 'management' | 'notifications' | 'settings';
type TabColor = '$mobileActionLink' | '$mobileTextTertiary';
type NavigationItem = {
  key: NavigationKey;
  anchor: string;
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  icon: (color: TabColor, strokeWidth: number) => ReactNode;
  voice?: boolean;
};

/** Full-width bottom navigation with a fixed raised walkie-talkie action. */
export function MobileNavigation({
  hidden = false,
  selected,
  busy,
  onHome,
  onChannels,
  onTasks,
  onCheckIn,
  onManagement,
  onNotifications,
  onSettings,
  unreadCount = 0,
  updateAvailable = false,
  canTalk = false,
  channelSelected = canTalk,
  transmitting = false,
  connecting = false,
  starting = false,
  getAudioLevel,
  onTalkStart,
  onTalkEnd,
  onTalkUnavailable,
}: {
  hidden?: boolean;
  selected: NavigationKey | null;
  busy: boolean;
  canTalk?: boolean;
  /** A channel must be chosen before the center mic may begin push-to-talk. */
  channelSelected?: boolean;
  transmitting?: boolean;
  connecting?: boolean;
  starting?: boolean;
  getAudioLevel?: () => Promise<number>;
  onTalkStart?: () => void;
  onTalkEnd?: () => void;
  onTalkUnavailable?: () => void;
  onHome: () => void;
  onChannels?: () => void;
  onTasks?: () => void;
  onCheckIn?: () => void;
  onManagement?: () => void;
  onNotifications?: () => void;
  onSettings: () => void;
  unreadCount?: number;
  updateAvailable?: boolean;
}) {
  const { t } = useMobileText();
  const held = useRef(false);
  const talkStarted = useRef(false);
  const lastNavigationPress = useRef<{ key: NavigationKey; at: number } | null>(null);
  const [micPressed, setMicPressed] = useState(false);
  const talkActive = transmitting || starting;
  const navigationSurface = useApplicationColor('surfaceWhiteThemed');
  const navigationDivider = useApplicationColor('neutralDivider');
  const [navigationWidth, setNavigationWidth] = useState(0);
  const navigationItems: NavigationItem[] = [
    {
      key: 'home',
      anchor: 'mobile:home',
      label: t('Trang chủ'),
      onPress: onHome,
      icon: () => <IconsaxNavigationIcon active={selected === 'home'} name="home" />,
    },
    ...(onManagement
      ? [
          {
            key: 'management' as const,
            anchor: 'mobile:management',
            label: t('Nhân viên'),
            onPress: onManagement,
            icon: () => <IconsaxNavigationIcon active={selected === 'management'} name="people" />,
          },
        ]
      : onCheckIn || onTasks
        ? [
            {
              key: (onCheckIn ? 'check-in' : 'tasks') as 'check-in' | 'tasks',
              anchor: 'mobile:tasks',
              label: onCheckIn ? t('Check-in') : t('Công việc'),
              onPress: onCheckIn ?? onTasks!,
              icon: (color: TabColor, strokeWidth: number) =>
                onCheckIn ? (
                  <QrCode size={22} color={color} strokeWidth={strokeWidth} />
                ) : (
                  <ListChecks size={22} color={color} strokeWidth={strokeWidth} />
                ),
            },
          ]
        : []),
    ...(onChannels
      ? [
          {
            key: 'channels' as const,
            anchor: 'mobile:voice',
            label: t('Bộ đàm'),
            onPress: onChannels,
            voice: true,
            icon: () => null,
          },
        ]
      : []),
    ...(onNotifications
      ? [
          {
            key: 'notifications' as const,
            anchor: 'mobile:notifications',
            label: t('Thông báo'),
            accessibilityLabel: t('Thông báo, {0} chưa đọc', unreadCount),
            onPress: onNotifications,
            icon: () => <NotificationIcon active={selected === 'notifications'} unreadCount={unreadCount} />,
          },
        ]
      : []),
    {
      key: 'settings',
      anchor: 'mobile:settings',
      label: t('Cài đặt'),
      accessibilityLabel: updateAvailable ? t('Cài đặt · Có bản mới') : t('Cài đặt'),
      onPress: onSettings,
      icon: () => <SettingsIcon active={selected === 'settings'} updateAvailable={updateAvailable} />,
    },
  ];
  const voiceIndex = navigationItems.findIndex((item) => item.voice);
  const center = ((voiceIndex + 0.5) * navigationWidth) / navigationItems.length;
  // WorkspaceApp already owns the device bottom safe area. Keep only the bar's visual breathing room here so the
  // navigation does not reserve the home-indicator inset twice.
  const bottomPadding = 4;
  const navigationSurfaceHeight = 124 + bottomPadding;
  const curveLeft = center - 72;
  const curveRight = center + 72;
  const navigationPath =
    voiceIndex >= 0
      ? `M0 48 H${curveLeft} C${curveLeft + 36} 48 ${center - 22} 20 ${center} 20 C${center + 22} 20 ${curveRight - 36} 48 ${curveRight} 48 H${navigationWidth} V${navigationSurfaceHeight} H0 Z`
      : `M0 48 H${navigationWidth} V${navigationSurfaceHeight} H0 Z`;
  const navigationTopPath =
    voiceIndex >= 0
      ? `M0 48 H${curveLeft} C${curveLeft + 36} 48 ${center - 22} 20 ${center} 20 C${center + 22} 20 ${curveRight - 36} 48 ${curveRight} 48 H${navigationWidth}`
      : `M0 48 H${navigationWidth}`;
  const navigationXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${navigationWidth} ${navigationSurfaceHeight}">
    <path fill="${navigationSurface}" stroke="${navigationSurface}" stroke-width="3" stroke-linejoin="round" d="${navigationPath}"/>
    <path fill="none" stroke="${navigationDivider}" stroke-opacity="0.55" stroke-width="1" d="${navigationTopPath}"/>
  </svg>`;
  const height = 24 + 76 + bottomPadding;
  const navigateOnce = (key: NavigationKey, onPress: () => void) => {
    const now = Date.now();
    if (lastNavigationPress.current?.key === key && now - lastNavigationPress.current.at < 350) return;
    lastNavigationPress.current = { key, at: now };
    onPress();
  };

  return (
    <YStack
      onLayout={({ nativeEvent }) => setNavigationWidth(nativeEvent.layout.width)}
      height={hidden ? 0 : height}
      marginTop={hidden ? 0 : -24}
      paddingTop={hidden ? 0 : 24}
      flexShrink={0}
      opacity={hidden ? 0 : 1}
      y={hidden ? 24 : 8}
      overflow={hidden ? 'hidden' : 'visible'}
      pointerEvents={hidden ? 'none' : 'box-none'}
      transition={
        [
          'quick',
          { duration: 220, easing: Easing.bezier(0.22, 1, 0.36, 1) },
        ] as unknown as import('react').ComponentProps<typeof YStack>['transition']
      }
      animateOnly={['height', 'marginTop', 'opacity', 'transform']}
    >
      {navigationWidth > 0 && (
        <YStack position="absolute" top={-24} left={0} height={navigationSurfaceHeight} zIndex={1} pointerEvents="none">
          <SvgAsset
            asset={{
              xml: navigationXml,
              uri: `data:image/svg+xml,${encodeURIComponent(navigationXml)}`,
              width: navigationWidth,
              height: navigationSurfaceHeight,
            }}
          />
        </YStack>
      )}
      <XStack height={100} marginTop={-24} paddingHorizontal={0} zIndex={3} alignItems="center">
        {navigationItems.map((item) =>
          item.voice
            ? VoiceNavigationTab({
                item,
                active: selected === item.key,
                busy,
                channelSelected,
                canTalk,
                transmitting,
                connecting,
                starting,
                talkActive,
                t,
                micPressed,
                onPressIn: () => {
                  held.current = false;
                  talkStarted.current = false;
                  setMicPressed(true);
                },
                onLongPress: () => {
                  held.current = true;
                  if (!channelSelected || !canTalk) {
                    onTalkUnavailable?.();
                    return;
                  }
                  talkStarted.current = true;
                  onTalkStart?.();
                },
                onPressOut: () => {
                  setMicPressed(false);
                  if (!talkStarted.current) return;
                  talkStarted.current = false;
                  onTalkEnd?.();
                },
                onPress: () => {
                  const wasHeld = held.current;
                  held.current = false;
                  if (!wasHeld) navigateOnce(item.key, item.onPress);
                },
                getAudioLevel,
              })
            : navigationTab({
                ...item,
                active: selected === item.key,
                busy,
                onPress: () => navigateOnce(item.key, item.onPress),
              }),
        )}
      </XStack>
      <YStack height={bottomPadding} backgroundColor="$surfaceWhiteThemed" />
    </YStack>
  );
}
function navigationTab({
  key,
  anchor,
  label,
  accessibilityLabel = label,
  active,
  busy,
  onPress,
  icon,
}: NavigationItem & { active: boolean; busy: boolean }) {
  return (
    <OnboardingAnchor key={key} id={anchor} flex={1}>
      <Button
        testID={`mobile-nav-${key}`}
        width="100%"
        height={100}
        hitSlop={12}
        padding={0}
        borderRadius={0}
        justifyContent="flex-end"
        intent="ghost"
        transition="quick"
        hoverStyle={{ backgroundColor: 'transparent', opacity: 1 }}
        pressStyle={{ backgroundColor: 'transparent', opacity: 1, scale: 0.98 }}
        zIndex={3}
        disabled={busy}
        aria-label={accessibilityLabel}
        accessibilityState={{ selected: active }}
        onPress={onPress}
      >
        <TabItem active={active} icon={icon} label={label} />
      </Button>
    </OnboardingAnchor>
  );
}
function VoiceNavigationTab({
  item,
  active,
  busy,
  channelSelected,
  canTalk,
  transmitting,
  connecting,
  starting,
  talkActive,
  t,
  micPressed,
  onPressIn,
  onLongPress,
  onPressOut,
  onPress,
  getAudioLevel,
}: {
  item: NavigationItem;
  active: boolean;
  busy: boolean;
  channelSelected: boolean;
  canTalk: boolean;
  transmitting: boolean;
  connecting: boolean;
  starting: boolean;
  talkActive: boolean;
  t: (value: string) => string;
  micPressed: boolean;
  onPressIn: () => void;
  onLongPress: () => void;
  onPressOut: () => void;
  onPress: () => void;
  getAudioLevel?: () => Promise<number>;
}) {
  return (
    <OnboardingAnchor key={item.key} id={item.anchor} flex={1}>
      <Button
        width="100%"
        height={100}
        hitSlop={12}
        padding={0}
        borderRadius={0}
        justifyContent="flex-start"
        flexDirection="column"
        gap={0}
        intent="ghost"
        transition="quick"
        hoverStyle={{ backgroundColor: 'transparent', opacity: 1 }}
        pressStyle={{ backgroundColor: 'transparent', opacity: 1, scale: 1 }}
        zIndex={3}
        disabled={busy}
        aria-label={talkActive ? t('Đang phát tiếng. Thả để tắt micro.') : item.label}
        accessibilityRole="button"
        accessibilityHint={
          !channelSelected
            ? t('Chạm để mở hoặc đóng danh sách kênh')
            : canTalk || transmitting
              ? t('Chạm để mở hoặc đóng danh sách kênh. Nhấn giữ để nói, thả để tắt micro.')
              : connecting || starting
                ? t('Đang kết nối bộ đàm')
                : t('Chạm để mở hoặc đóng danh sách kênh')
        }
        accessibilityState={{ busy: connecting || starting, selected: active }}
        delayLongPress={350}
        onPressIn={onPressIn}
        onLongPress={onLongPress}
        onPressOut={onPressOut}
        onPress={onPress}
      >
        <YStack
          pointerEvents="none"
          width={72}
          height={72}
          alignItems="center"
          justifyContent="center"
          zIndex={3}
          y={4}
        >
          <VoiceMic
            pressed={micPressed}
            channelUiOpen={active}
            transmitting={transmitting}
            starting={starting}
            pending={connecting || starting}
            getAudioLevel={getAudioLevel}
          />
        </YStack>
        <Text
          fontSize={12}
          lineHeight={16}
          marginTop={4}
          y={4}
          color="$mobileTextTertiary"
          $theme-dark={{ color: '$surfaceWhite' }}
          fontWeight="500"
          numberOfLines={1}
          pointerEvents="none"
        >
          {item.label}
        </Text>
      </Button>
    </OnboardingAnchor>
  );
}

function NotificationIcon({ active, unreadCount }: { active: boolean; unreadCount: number }) {
  return (
    <XStack width={24} height={24} alignItems="center" flexShrink={0}>
      <IconsaxNavigationIcon active={active} name="notification" />
      {unreadCount > 0 && (
        <YStack
          width={unreadCount > 9 ? undefined : 14}
          minWidth={14}
          height={14}
          flexShrink={0}
          paddingHorizontal={unreadCount > 9 ? 3 : 0}
          marginLeft={-5}
          marginTop={-15}
          borderRadius={999}
          backgroundColor="$feedCount"
          alignItems="center"
          justifyContent="center"
        >
          <Text fontSize={8} lineHeight={10} fontWeight="700" color="$surfaceWhite" textAlign="center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </Text>
        </YStack>
      )}
    </XStack>
  );
}

function SettingsIcon({ active, updateAvailable }: { active: boolean; updateAvailable: boolean }) {
  return (
    <XStack alignItems="center" justifyContent="center" width={24}>
      <IconsaxNavigationIcon active={active} name="setting" />
      {updateAvailable && (
        <YStack
          width={7}
          height={7}
          borderRadius={4}
          marginLeft={-2}
          marginTop={-21}
          backgroundColor="$actionTextThemed"
        />
      )}
    </XStack>
  );
}

function TabItem({
  active,
  icon,
  label,
}: {
  active: boolean;
  icon: (color: TabColor, strokeWidth: number) => ReactNode;
  label: string;
}) {
  const color: TabColor = active ? '$mobileActionLink' : '$mobileTextTertiary';
  const strokeWidth = active ? 2.6 : 2;
  return (
    <YStack pointerEvents="none" width="100%" height={76} paddingTop={8} alignItems="center" y={10} transition="quick">
      <YStack width={48} height={36} justifyContent="center" alignItems="center" zIndex={3}>
        <YStack scale={active ? 1.06 : 1} transition="quick">
          {icon(color, strokeWidth)}
        </YStack>
      </YStack>
      <Text
        fontSize={11}
        lineHeight={16}
        color={color}
        $theme-dark={{ color: '$surfaceWhite' }}
        fontWeight={active ? '700' : '500'}
        numberOfLines={1}
        maxWidth="100%"
      >
        {label}
      </Text>
    </YStack>
  );
}

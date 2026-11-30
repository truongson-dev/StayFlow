import { OnboardingAnchor } from '@di/ui';
import { ResizeDivider } from '@di/ui/resize-divider.web';
import { personInitials, translateUi, useUiLanguage } from '@/shared/lib';
import {
  getNavigationWidth,
  setNavigationWidth,
  subscribeNavigationWidth,
  clampNavigationWidth,
  navigationWidthLimits,
} from '@/shared/platform';
import {
  Fragment,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import {
  ControlDensityProvider,
  Bed,
  CalendarClock,
  Clipboard,
  Bell,
  Settings,
  NavigationRailItem,
  MobileSubHeader,
  UserRound,
  Users,
  SvgAsset,
  diidCompanyAsset,
  Text,
  Separator,
  XStack,
  YStack,
} from '@di/ui';

export type OperationTab = 'reservation' | 'booking' | 'dispatch' | 'staff';
interface Props extends PropsWithChildren {
  dutyControl?: ReactNode;
  /** The slim "Có bản extension mới" bar above the content; the app decides when it shows. */
  updateBanner?: ReactNode;
  /** The signed-in person's name and email; the avatar reads the name's initials (R5-22), the email without one. */
  actorName?: string | null;
  actorEmail?: string | null;
  title: string;
  tab: OperationTab | null;
  tabs: OperationTab[];
  onTab: (tab: OperationTab) => void;
  onSettings: () => void;
  onProfile: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  unreadCount?: number;
  activeAction?: 'notifications' | 'settings' | 'profile';
  notificationLayout?: boolean;
  headingAdornment?: ReactNode;
  headingActions?: ReactNode;
  centeredHeading?: boolean;
  containedContent?: boolean;
  hideHeading?: boolean;
  compactLayout?: boolean;
  dispatchLayout?: boolean;
}
const labels: Record<OperationTab, string> = {
  reservation: 'Lưu trú',
  booking: 'Đặt phòng',
  dispatch: 'Công việc',
  staff: 'Nhân viên',
};

export function OperationsShell({
  children,
  dutyControl,
  updateBanner,
  actorName,
  actorEmail,
  title,
  tab,
  tabs,
  onTab,
  onSettings,
  onProfile,
  onBack,
  headingAdornment,
  headingActions,
  centeredHeading,
  containedContent,
  compactLayout,
  dispatchLayout,
  hideHeading,
  onNotifications,
  unreadCount,
  activeAction,
  notificationLayout,
}: Props) {
  useUiLanguage();
  const savedWidth = useSyncExternalStore(subscribeNavigationWidth, getNavigationWidth, () => 88);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const navigationRailWidth = dragWidth ?? savedWidth;
  const collapsed = navigationRailWidth < 72;
  const initials = personInitials(actorName, actorEmail);
  // Reception and booking details remain within the stay workspace, without a separate navigation destination.
  const activeTab = tab === 'booking' ? 'reservation' : tab;
  const navigationGroups = [
    onNotifications
      ? [
          {
            id: 'notifications',
            label: translateUi('Thông báo'),
            accessibleLabel: translateUi('Thông báo, {0} chưa đọc', unreadCount ?? 0),
            icon: (
              <Bell size={20} color={activeAction === 'notifications' ? '$primaryForeground' : '$actionMutedThemed'} />
            ),
            count: unreadCount ?? 0,
            active: activeAction === 'notifications',
            onPress: onNotifications,
          },
        ]
      : [],
    tabs.map((value) => {
      const Icon =
        value === 'reservation' ? Bed : value === 'booking' ? CalendarClock : value === 'staff' ? Users : Clipboard;
      return {
        id: value,
        label: translateUi(labels[value]),
        icon: <Icon size={20} color={activeTab === value ? '$primaryForeground' : '$actionMutedThemed'} />,
        active: activeTab === value,
        onPress: () => onTab(value),
      };
    }),
    [
      {
        id: 'settings',
        label: translateUi('Cài đặt'),
        icon: <Settings size={20} color={activeAction === 'settings' ? '$primaryForeground' : '$actionMutedThemed'} />,
        active: activeAction === 'settings',
        onPress: onSettings,
      },
      {
        id: 'profile',
        label: actorName?.trim().split(/\s+/).slice(-2).join(' ') || translateUi('Cá nhân'),
        accessibleLabel: translateUi('Hồ sơ cá nhân'),
        icon: (
          <YStack
            width={28}
            height={28}
            borderRadius="$circle"
            backgroundColor="$operationsProfileSurfaceThemed"
            alignItems="center"
            justifyContent="center"
          >
            {initials ? (
              <Text variant="caption" fontWeight="700" color="$actionTextThemed">
                {initials}
              </Text>
            ) : (
              <UserRound size={20} color="$actionTextThemed" />
            )}
          </YStack>
        ),
        active: activeAction === 'profile',
        onPress: onProfile,
      },
    ],
  ];
  return (
    <ControlDensityProvider density="comfortable">
      <XStack
        className="operations-shell"
        style={{ '--di-dialog-inline-end': `${navigationRailWidth}px` } as CSSProperties}
        backgroundColor="$operationsSurfaceSubtleThemed"
        height="100%"
        flex={1}
        minHeight={0}
        width="100%"
        overflow="hidden"
      >
        <YStack flex={1} minWidth={0} height="100%" minHeight={0}>
          <YStack
            className={compactLayout ? 'operations-print-content' : undefined}
            id="operations-page"
            minHeight={0}
            style={{
              overflowY: 'hidden',
              overflowX: 'hidden',
            }}
            role="main"
            flex={1}
            minWidth={0}
          >
            {headingAdornment && (
              <YStack alignItems="center" marginBottom={1}>
                {headingAdornment}
              </YStack>
            )}
            {!notificationLayout && (!hideHeading || headingActions || onBack) && (
              <YStack flexShrink={0} paddingHorizontal={16} paddingBottom={headingActions ? 8 : 0}>
                <MobileSubHeader
                  title={hideHeading ? undefined : translateUi(title)}
                  titleId={hideHeading ? undefined : 'operation-heading'}
                  titleTabIndex={hideHeading ? undefined : -1}
                  onBack={onBack}
                  backLabel={translateUi('Quay lại')}
                  action={headingActions}
                  presentation="operations"
                  centered={centeredHeading}
                  headingLevel={hideHeading ? undefined : 1}
                />
              </YStack>
            )}
            {updateBanner && (
              <YStack flexShrink={0} paddingHorizontal={16} paddingTop={8}>
                {updateBanner}
              </YStack>
            )}
            <YStack
              id="operations-content"
              paddingHorizontal={notificationLayout || dispatchLayout ? 0 : 16}
              paddingTop={notificationLayout || dispatchLayout ? 0 : 8}
              paddingBottom={notificationLayout || dispatchLayout ? 0 : 16}
              flex={1}
              minHeight={0}
              minWidth={0}
              style={{ overflowY: containedContent ? 'hidden' : 'auto', overflowX: 'hidden', gap: 16 }}
            >
              {children}
            </YStack>
          </YStack>
        </YStack>
        <OnboardingAnchor id="extension:divider" width={8} minHeight={0}>
          <ResizeDivider
            label={translateUi('Điều chỉnh độ rộng thanh điều hướng')}
            controls="operations-navigation"
            value={navigationRailWidth}
            min={navigationWidthLimits.min}
            max={navigationWidthLimits.max}
            growsToward="left"
            clamp={clampNavigationWidth}
            onPreview={setDragWidth}
            onCommit={setNavigationWidth}
          />
        </OnboardingAnchor>
        <YStack
          role="complementary"
          className="operations-sidebar"
          data-collapsed={collapsed}
          aria-label="StayFlow"
          width={navigationRailWidth}
          flexShrink={0}
          minHeight={0}
          paddingVertical="$sm"
          borderLeftWidth={1}
          borderColor="$operationsNavigationBorderThemed"
          backgroundColor="$background"
          alignItems="center"
        >
          <OnboardingAnchor id="extension:navigation" flex={1} width="100%" minHeight={0}>
            <YStack
              id="operations-navigation"
              width="100%"
              flex={1}
              minHeight={0}
              paddingHorizontal={collapsed ? 5 : 6}
              gap={12}
              style={{ overflowY: 'auto', overflowX: 'hidden' }}
            >
              <YStack height={collapsed ? 48 : 72} gap={6} flexShrink={0} alignItems="center" justifyContent="center">
                <YStack width={36} height={36} borderRadius={18} overflow="hidden">
                  <SvgAsset asset={diidCompanyAsset} width={36} height={36} label="StayFlow" />
                </YStack>
                {!collapsed && (
                  <Text fontSize={12} lineHeight={16} fontWeight="700">
                    StayFlow
                  </Text>
                )}
              </YStack>
              {navigationGroups.map((items, group) => (
                <YStack
                  key={group}
                  width="100%"
                  gap={4}
                  flexShrink={0}
                  marginTop={group === 2 ? 'auto' : undefined}
                  role={group === 1 && items.length ? 'navigation' : undefined}
                  aria-label={group === 1 && items.length ? translateUi('Vận hành') : undefined}
                >
                  {group > 0 && items.length > 0 && <Separator width={32} alignSelf="center" marginVertical={6} />}
                  {items.map((item) => (
                    <Fragment key={item.id}>
                      {item.id === 'profile' && dutyControl && (
                        <OnboardingAnchor id="extension:shift">
                          <YStack alignItems="center" gap={2} paddingVertical={4}>
                            {dutyControl}
                            {!collapsed && (
                              <Text fontSize={12} lineHeight={16} color="$actionMutedThemed" textAlign="center">
                                {translateUi('Ca làm việc')}
                              </Text>
                            )}
                          </YStack>
                        </OnboardingAnchor>
                      )}
                      <OnboardingAnchor id={`extension:${item.id}`}>
                        <NavigationRailItem
                          collapsed={collapsed}
                          icon={item.icon}
                          label={item.label}
                          accessibleLabel={'accessibleLabel' in item ? item.accessibleLabel : item.label}
                          active={item.active}
                          count={'count' in item ? item.count : undefined}
                          onPress={item.onPress}
                        />
                      </OnboardingAnchor>
                    </Fragment>
                  ))}
                </YStack>
              ))}
            </YStack>
          </OnboardingAnchor>
        </YStack>
      </XStack>
    </ControlDensityProvider>
  );
}
